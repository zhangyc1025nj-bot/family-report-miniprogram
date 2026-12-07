const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

exports.main = async (event, context) => {
  const db = cloud.database()
  
  try {
    // 1. 获取所有用户的个性化设置
    const settingsRes = await db.collection('user_settings').get()
    const settingsList = settingsRes.data

    for (let i = 0; i < settingsList.length; i++) {
      const setting = settingsList[i]
      try {
        await cloud.openapi.subscribeMessage.send({
          touser: setting._openid, // 发给谁
          templateId: 'DWOZhjP4AyR4HXcUiB_kxuOpCavj839Dh8ay2Lf7-Hk', 
          page: 'pages/publish/publish',
          data: {
            name1: { value: setting.nickName }, // 👈 用用户设置的昵称
            thing3: { value: '每日报备打卡' }, 
            thing9: { value: setting.note },    // 👈 用用户自己写的备注
            time11: { value: '每天 ' + setting.time } // 👈 用用户选的时间
          }
        })
      } catch (err) {
        console.log(`发送给 ${setting._openid} 失败：`, err)
      }
    }
    return { success: true }
  } catch (err) {
    console.error(err)
    return { success: false, error: err }
  }
}