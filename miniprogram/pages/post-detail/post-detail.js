const db = wx.cloud.database()
const { createLikeNotice } = require('../../utils/interaction')

Page({
  data: {
    postId: '',
    post: {},
    comments: [],
    commentContent: '',
    nickName: '家人'
  },

  onLoad: function (options) {
    const nickName = wx.getStorageSync('myNickName') || '家人'
    this.setData({ postId: options.id || '', nickName })
    if (options.id) {
      this.loadPost(options.id)
      this.loadComments(options.id)
    }
  },

  loadPost: function (id) {
    const likedPostIds = wx.getStorageSync('likedPosts') || []
    db.collection('posts').doc(id).get().then(res => {
      const post = res.data
      this.setData({
        post: Object.assign({}, post, {
          timeText: this.formatTime(post.createTime),
          isLiked: likedPostIds.includes(id)
        })
      })
    }).catch(err => {
      console.error('读取帖子失败：', err)
      wx.showToast({ title: '帖子加载失败', icon: 'none' })
    })
  },

  loadComments: function (postId) {
    db.collection('comments').where({ postId }).orderBy('createTime', 'asc').get()
      .then(res => {
        const comments = (res.data || []).map(item => Object.assign({}, item, {
          timeText: this.formatTime(item.createTime)
        }))
        this.setData({ comments })
      })
      .catch(err => console.error('读取帖子评论失败：', err))
  },

  onCommentInput: function (e) {
    this.setData({ commentContent: e.detail.value })
  },

  submitComment: function () {
    const content = (this.data.commentContent || '').trim()
    if (!content) {
      wx.showToast({ title: '先写下评论内容', icon: 'none' })
      return
    }

    db.collection('comments').add({
      data: {
        postId: this.data.postId,
        targetId: this.data.postId,
        targetType: 'post',
        familyId: this.data.post.familyId || '',
        recipientOpenid: this.data.post._openid || '',
        content,
        nickName: this.data.nickName,
        isRead: false,
        createTime: db.serverDate()
      }
    }).then(() => {
      this.setData({ commentContent: '' })
      this.loadComments(this.data.postId)
      this.loadPost(this.data.postId)
    }).catch(err => {
      console.error('发送评论失败：', err)
      wx.showToast({ title: '评论发送失败', icon: 'none' })
    })
  },

  deleteComment: function (e) {
    const id = e.currentTarget.dataset.id
    wx.showModal({
      title: '删除评论',
      content: '确定删除这条评论吗？',
      success: res => {
        if (!res.confirm) return
        db.collection('comments').doc(id).remove().then(() => {
          this.loadComments(this.data.postId)
        }).catch(err => {
          console.error('删除评论失败：', err)
          wx.showToast({ title: '删除失败', icon: 'none' })
        })
      }
    })
  },

  toggleLike: function () {
    const { post, postId } = this.data
    if (!post || !postId) return
    const isLiked = !post.isLiked
    const likes = isLiked ? (post.likes || 0) + 1 : Math.max(0, (post.likes || 0) - 1)
    this.setData({ 'post.isLiked': isLiked, 'post.likes': likes })

    const likedPostIds = wx.getStorageSync('likedPosts') || []
    wx.setStorageSync('likedPosts', isLiked
      ? likedPostIds.concat(postId)
      : likedPostIds.filter(id => id !== postId))

    db.collection('posts').doc(postId).update({
      data: { likes: db.command.inc(isLiked ? 1 : -1) }
    }).then(() => {
      if (isLiked) createLikeNotice('post', postId, post._openid)
    }).catch(err => console.error('更新帖子点赞失败：', err))
  },

  openLocation: function () {
    const { latitude, longitude, locationName } = this.data.post
    if (!latitude || !longitude) return
    wx.openLocation({
      latitude: Number(latitude),
      longitude: Number(longitude),
      name: locationName || '帖子位置',
      scale: 16
    })
  },

  previewImage: function (e) {
    wx.previewImage({
      current: e.currentTarget.dataset.current,
      urls: this.data.post.images || []
    })
  },

  formatTime: function (value) {
    if (!value) return ''
    const date = new Date(value)
    const seconds = Math.floor((Date.now() - date.getTime()) / 1000)
    if (seconds < 60) return '刚刚'
    if (seconds < 3600) return Math.floor(seconds / 60) + '分钟前'
    if (seconds < 86400) return Math.floor(seconds / 3600) + '小时前'
    return `${date.getMonth() + 1}月${date.getDate()}日`
  }
})
