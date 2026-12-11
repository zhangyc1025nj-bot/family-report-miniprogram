const db = wx.cloud.database()

function getAll(collectionName) {
  const rows = []
  const fetchPage = (skip) => db.collection(collectionName).skip(skip).limit(100).get().then(res => {
    const page = res.data || []
    rows.push.apply(rows, page)
    if (page.length < 100) return rows
    return fetchPage(skip + page.length)
  })
  return fetchPage(0)
}

function countMatches(text, keyword) {
  if (!text || !keyword) return 0
  let count = 0
  let from = 0
  while (from < text.length) {
    const index = text.indexOf(keyword, from)
    if (index < 0) break
    count += 1
    from = index + keyword.length
  }
  return count
}

function makeSummary(text, keyword) {
  const value = (text || '').replace(/\s+/g, ' ').trim()
  if (value.length <= 90) return value
  const matchAt = value.indexOf(keyword)
  const start = matchAt > 28 ? matchAt - 28 : 0
  const excerpt = value.slice(start, start + 90)
  return `${start > 0 ? '…' : ''}${excerpt}${start + 90 < value.length ? '…' : ''}`
}

function rankItems(items, keyword, type) {
  const terms = keyword.split(/\s+/).filter(Boolean)
  return items.map(item => {
    const content = [item.title, item.content, item.location, item.locationName, item.nickName].filter(Boolean).join(' ').toLowerCase()
    const score = terms.reduce((sum, term) => sum + countMatches(content, term.toLowerCase()), 0)
    if (!score) return null
    const summarySource = [item.title, item.content].filter(Boolean).join('：') || item.location || item.locationName || ''
    return Object.assign({}, item, {
      searchScore: score,
      summary: makeSummary(summarySource, terms[0]),
      timeText: formatTime(item.createTime),
      resultType: type === 'post' ? '分享' : ({ status: '状态', trip: '行程', mood: '心情' }[item.type] || '报备'),
      targetType: type
    })
  }).filter(Boolean).sort((a, b) => b.searchScore - a.searchScore || toTime(b.createTime) - toTime(a.createTime))
}

function toTime(value) {
  const time = value ? new Date(value).getTime() : 0
  return isNaN(time) ? 0 : time
}

function formatTime(value) {
  if (!value) return ''
  const date = new Date(value)
  if (isNaN(date.getTime())) return ''
  return `${date.getMonth() + 1}月${date.getDate()}日 ${('0' + date.getHours()).slice(-2)}:${('0' + date.getMinutes()).slice(-2)}`
}

Page({
  data: {
    keyword: '',
    posts: [],
    reports: [],
    loading: true,
    hasAnyResult: false
  },

  onLoad: function (options) {
    let keyword = options.keyword || ''
    try {
      keyword = decodeURIComponent(keyword)
    } catch (err) {
      // 参数若已解码或含有不完整百分号，保留原值继续搜索。
    }
    keyword = keyword.trim()
    wx.setNavigationBarTitle({ title: keyword ? `搜索：${keyword}` : '搜索结果' })
    this.setData({ keyword })
    if (keyword) this.search(keyword)
    else this.setData({ loading: false })
  },

  search: function (keyword) {
    this.setData({ loading: true })
    Promise.all([getAll('posts'), getAll('reports')]).then(([posts, reports]) => {
      const rankedPosts = rankItems(posts, keyword, 'post')
      const rankedReports = rankItems(reports, keyword, 'report')
      this.setData({
        posts: rankedPosts,
        reports: rankedReports,
        hasAnyResult: rankedPosts.length > 0 || rankedReports.length > 0,
        loading: false
      })
    }).catch(err => {
      console.error('搜索内容失败：', err)
      this.setData({ loading: false, hasAnyResult: false })
      wx.showToast({ title: '搜索失败，请稍后重试', icon: 'none' })
    })
  },

  openResult: function (e) {
    const id = e.currentTarget.dataset.id
    const type = e.currentTarget.dataset.type
    if (!id) return
    const page = type === 'post' ? 'post-detail' : 'detail'
    wx.navigateTo({ url: `/pages/${page}/${page}?id=${encodeURIComponent(id)}` })
  }
})
