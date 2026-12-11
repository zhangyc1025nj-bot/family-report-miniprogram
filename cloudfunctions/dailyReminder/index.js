const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()
const TEMPLATE_ID = 'DWOZhjP4AyR4HXcUiB_kxuOpCavj839Dh8ay2Lf7-Hk'

function getBeijingDate(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(date)
  const values = {}
  parts.forEach(part => { if (part.type !== 'literal') values[part.type] = part.value })
  return `${values.year}-${values.month}-${values.day}`
}

exports.main = async () => {
  try {
    // 每天只触发一次（22:00）；并发发送已授权的提醒，减少 3 秒运行时间。
    const settingsRes = await db.collection('user_settings').where({ reminderPending: true }).limit(100).get()
    const today = getBeijingDate(new Date())
    const dateParts = today.split('-')
    const reminderTimeText = `${dateParts[0]}年${Number(dateParts[1])}月${Number(dateParts[2])}日 22:00`
    const tasks = (settingsRes.data || []).map(async setting => {
      if (!setting._openid || setting.lastReminderSentDate === today) return { success: false, skipped: true }

      const attemptKey = `${today}_22:00`
      if (setting.lastReminderAttemptKey === attemptKey) return { success: false, skipped: true }

      // 先占用本次授权，避免定时任务重试导致重复发送。
      await db.collection('user_settings').doc(setting._id).update({
        data: { reminderPending: false, lastReminderAttemptKey: attemptKey }
      })

      try {
        await cloud.openapi.subscribeMessage.send({
          touser: setting._openid,
          templateId: TEMPLATE_ID,
          page: 'pages/publish/publish',
          data: {
            name1: { value: String(setting.nickName || '家人').slice(0, 20) },
            thing3: { value: '每日报备打卡' },
            thing9: { value: String(setting.note || '记得给家人报个平安').slice(0, 20) },
            time11: { value: reminderTimeText }
          }
        })
        await db.collection('user_settings').doc(setting._id).update({
          data: { lastReminderSentDate: today, lastReminderSentAt: db.serverDate() }
        })
        return { success: true }
      } catch (err) {
        console.error(`给 ${setting._openid} 发送报备提醒失败：`, err)
        return { success: false, message: err.message || String(err) }
      }
    })

    const results = await Promise.all(tasks)
    return { success: true, checked: results.length, sent: results.filter(item => item.success).length }
  } catch (err) {
    console.error('每日提醒任务失败：', err)
    return { success: false, message: err.message || String(err) }
  }
}
