const db = wx.cloud.database()

function createLikeNotice(targetType, targetId, recipientOpenid) {
  if (!targetId || !recipientOpenid) return Promise.resolve()

  return wx.cloud.callFunction({ name: 'getUserOpenId' }).then(res => {
    const actorOpenid = res.result && res.result.openid
    if (!actorOpenid || actorOpenid === recipientOpenid) return null

    return db.collection('message_likes').add({
      data: {
        targetType,
        targetId,
        recipientOpenid,
        nickName: wx.getStorageSync('myNickName') || '家人',
        actionType: 'like',
        content: '觉得很赞',
        isRead: false,
        createTime: db.serverDate()
      }
    })
  }).catch(err => {
    console.error('保存点赞互动消息失败：', err)
  })
}

module.exports = { createLikeNotice }