const db = wx.cloud.database()
const { createLikeNotice } = require('../../utils/interaction')
const { getFamilyMediaUrls, toDisplayImages } = require('../../utils/family-media')
const { resolveFamilyMembership } = require('../../utils/family')
const { openDeleteConfirm, cancelDeleteConfirm, confirmDeleteAction } = require('../../utils/delete-confirm')

Page({
  data: {
    postId: '',
    familyId: '',
    openid: '',
    post: {},
    comments: [],
    commentContent: '',
    nickName: '家人'
  },

  onLoad: function (options) {
    const nickName = wx.getStorageSync('myNickName') || '家人'
    this.setData({ postId: options.id || '', nickName })
    if (options.id) {
      wx.cloud.callFunction({ name: 'getUserOpenId' }).then(openRes => {
        const openid = openRes.result && openRes.result.openid
        if (!openid) throw new Error('无法识别当前用户')
        const cachedId = wx.getStorageSync('myFamilyOpenid') === openid ? wx.getStorageSync('myFamilyId') : ''
        return resolveFamilyMembership(db, openid, cachedId).then(membership => {
          if (!membership.familyId) throw new Error('请先加入家庭后查看分享')
          this.setData({ openid, familyId: membership.familyId })
          return Promise.all([this.loadPost(options.id), this.loadComments(options.id)])
        })
      }).catch(error => {
        console.error('初始化分享详情失败：', error)
        wx.showToast({ title: error.message || '分享加载失败', icon: 'none' })
      })
    }
  },

  loadPost: function (id) {
    const likedPostIds = wx.getStorageSync('likedPosts') || []
    if (!this.data.familyId) return Promise.resolve()
    return wx.cloud.callFunction({ name: 'familyContent', data: { action: 'getContentItem', kind: 'post', id } }).then(response => {
      const result = response && response.result
      if (!result || !result.success || !result.item) throw new Error((result && result.message) || '分享不存在或不属于当前家庭')
      const post = result.item
      return getFamilyMediaUrls([{ type: 'post', id }]).then(urls => this.setData({
        post: Object.assign({}, post, {
          timeText: this.formatTime(post.createTime),
          isLiked: likedPostIds.includes(id),
          displayImages: toDisplayImages(post.images, urls)
        })
      }))
    }).catch(err => {
      console.error('读取帖子失败：', err)
      wx.showToast({ title: '帖子加载失败', icon: 'none' })
    })
  },

  loadComments: function (postId) {
    if (!this.data.familyId) return Promise.resolve()
    return wx.cloud.callFunction({ name: 'familyContent', data: { action: 'getContentComments', kind: 'post', id: postId } })
      .then(response => {
        const result = response && response.result
        if (!result || !result.success) throw new Error((result && result.message) || '评论读取失败')
        const source = result.items || []
        return getFamilyMediaUrls(source.map(item => ({ type: 'comment', id: item._id }))).then(urls => {
          const comments = source.map(item => Object.assign({}, item, {
            timeText: this.formatTime(item.createTime)
          }))
          this.setData({ comments })
        })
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

    wx.cloud.callFunction({ name: 'familyContent', data: {
      action: 'createComment', targetType: 'post', targetId: this.data.postId,
      content, nickName: this.data.nickName
    } }).then(response => {
      const result = response && response.result
      if (!result || !result.success) throw new Error((result && result.message) || '评论发送失败')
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
    openDeleteConfirm(this, { title: '删除评论', content: '确定删除这条评论吗？' }, () => {
      wx.cloud.callFunction({ name: 'familyContent', data: { action: 'deleteComment', id } }).then(response => {
        const result = response && response.result
        if (!result || !result.success) throw new Error((result && result.message) || '删除失败')
        this.loadComments(this.data.postId)
      }).catch(err => {
        console.error('删除评论失败：', err)
        wx.showToast({ title: '删除失败', icon: 'none' })
      })
    })
  },

  handleDeleteConfirm: function () { confirmDeleteAction(this) },
  handleDeleteCancel: function () { cancelDeleteConfirm(this) },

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

    wx.cloud.callFunction({ name: 'familyInteractions', data: {
      action: 'changeLike', targetType: 'post', targetId: postId, delta: isLiked ? 1 : -1
    } }).then(response => {
      if (!response.result || !response.result.success) throw new Error((response.result && response.result.message) || '点赞更新失败')
      this.setData({ 'post.likes': response.result.likes })
      if (isLiked) createLikeNotice('post', postId, post._openid)
    }).catch(err => {
      console.error('更新帖子点赞失败：', err)
      this.setData({ 'post.isLiked': !isLiked, 'post.likes': post.likes || 0 })
      const currentIds = wx.getStorageSync('likedPosts') || []
      wx.setStorageSync('likedPosts', isLiked
        ? currentIds.filter(id => id !== postId)
        : currentIds.concat(postId))
      wx.showToast({ title: '点赞没有保存成功，请重试', icon: 'none' })
    })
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
      urls: this.data.post.displayImages || []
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
