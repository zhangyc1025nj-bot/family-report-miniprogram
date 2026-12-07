const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

exports.main = async (event, context) => {
  const { targetName } = event // 接收前端传来的被催促人名字

  try {
    // 查找这个人的 openid（这里简化：从 reports 库里找最近发过报备的这个人）
    const db = cloud.database()
    const res = await db.collection('reports').where({
      nickName: targetName
    }).orderBy('createTime', 'desc').limit(1).get()

    if (res.data.length === 0) {
      return { success: false, msg: '没找到这个人的记录，无法发送' }
    }

    const targetOpenid = res.data[0]._openid

    // 发送订阅消息（这里还是用你那套日程提醒模板）
    await cloud.openapi.subscribeMessage.send({
      touser: targetOpenid,
      templateId: 'DWOZhjP4AyR4HXcUiB_kxuOpCavj839Dh8ay2Lf7-Hk', 
      page: 'pages/publish/publish', // 点通知直接跳到发布页
      data: {
        name1: { value: '家人' }, 
        thing3: { value: '催报备啦！' }, 
        thing9: { value: '好久没看到你的动态了，赶紧发一条吧~' }, 
        time11: { value: '现在' }
      }
    })

    return { success: true }
  } catch (err) {
    console.error(err)
    return { success: false, err }
  }
}