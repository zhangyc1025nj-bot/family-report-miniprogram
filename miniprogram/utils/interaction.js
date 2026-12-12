function createLikeNotice(targetType, targetId, recipientOpenid) {
  if (!targetId || !recipientOpenid) return Promise.resolve()
  return wx.cloud.callFunction({ name: 'familyInteractions', data: {
    action: 'createLikeNotice',
    targetType,
    targetId,
    nickName: wx.getStorageSync('myNickName') || '家人'
  } }).then(response => {
    if (!response.result || !response.result.success) throw new Error((response.result && response.result.message) || '点赞提醒保存失败')
  }).catch(err => {
    console.error('保存点赞互动消息失败：', err)
  })
}

module.exports = { createLikeNotice }
