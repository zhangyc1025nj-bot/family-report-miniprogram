const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

exports.main = async (event, context) => {
  const callerOpenid = cloud.getWXContext().OPENID
  const targetOpenid = event && event.targetOpenid
  const familyId = event && event.familyId

  if (!callerOpenid || !targetOpenid || !familyId) {
    return { success: false, msg: '缺少家庭成员信息，请重新进入家人页面' }
  }
  if (callerOpenid === targetOpenid) {
    return { success: false, msg: '不能催自己报备' }
  }

  try {
    const db = cloud.database()
    const memberQuery = db.collection('family_members')
    const results = await Promise.all([
      memberQuery.where({ familyId, openid: callerOpenid }).limit(1).get(),
      memberQuery.where({ familyId, openid: targetOpenid }).limit(1).get()
    ])

    if (!results[0].data.length || !results[1].data.length) {
      return { success: false, msg: '只能提醒同一家庭中的家人' }
    }

    await cloud.openapi.subscribeMessage.send({
      touser: targetOpenid,
      templateId: 'DWOZhjP4AyR4HXcUiB_kxuOpCavj839Dh8ay2Lf7-Hk',
      page: 'pages/publish/publish',
      data: {
        name1: { value: '家人' },
        thing3: { value: '催报备啦！' },
        thing9: { value: '家人想看看你的近况，方便时发一条报备吧~' },
        time11: { value: '现在' }
      }
    })

    return { success: true }
  } catch (err) {
    console.error('发送催报备订阅消息失败：', err)
    return { success: false, msg: '提醒发送失败，请确认对方已允许接收订阅消息', error: err && err.errMsg }
  }
}
