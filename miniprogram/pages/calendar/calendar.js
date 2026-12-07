const db = wx.cloud.database()

Page({
  data: {
    year: 2024,
    month: 1,
    days: [],
    selectedDay: null,
    selectedReports: [],
    allReports: [] 
  },

  onLoad: function () {
    const now = new Date()
    this.setData({
      year: now.getFullYear(),
      month: now.getMonth() + 1
    })
    this.generateCalendar()
  },

  onShow: function () {
    this.loadMonthData()
  },

  // 1. 去数据库拉取本月的所有报备
  loadMonthData: function () {
    const { year, month } = this.data
    const start = new Date(year, month - 1, 1).getTime()
    const end = new Date(year, month, 0, 23, 59, 59).getTime()

    wx.showLoading({ title: '加载中...' })
    db.collection('reports')
      .where({
        createTime: db.command.gte(new Date(start)).and(db.command.lte(new Date(end)))
      })
      .get()
      .then(res => {
        wx.hideLoading()
        this.setData({ allReports: res.data })
        this.generateCalendar() 
      })
      .catch(err => {
        wx.hideLoading()
        console.error(err)
      })
  },

  // 2. 画日历格子
  generateCalendar: function () {
    const { year, month, allReports } = this.data
    const daysInMonth = new Date(year, month, 0).getDate()
    const firstDayIndex = new Date(year, month - 1, 1).getDay() 

    let daysArray = []
    
    for (let i = 0; i < firstDayIndex; i++) {
      daysArray.push({ empty: true, index: 'empty-' + i })
    }

    for (let i = 1; i <= daysInMonth; i++) {
      const hasReport = allReports.some(report => {
        const reportDate = new Date(report.createTime)
        return reportDate.getDate() === i
      })

      daysArray.push({
        day: i,
        empty: false,
        hasReport: hasReport,
        index: 'day-' + i
      })
    }

    this.setData({ days: daysArray })
  },

  // 3. 点击某一天的逻辑
  selectDay: function (e) {
    const day = e.currentTarget.dataset.day
    this.setData({ selectedDay: day })

    const { allReports } = this.data
    const typeMap = { status: '状态', trip: '行程', mood: '心情' }

    // 过滤出这一天的报备
    const dayReports = allReports.filter(report => {
      const reportDate = new Date(report.createTime)
      return reportDate.getDate() === day
    }).map(item => {
      return {
        ...item,
        typeText: typeMap[item.type] || '报备'
      }
    })

    this.setData({ selectedReports: dayReports })
  },

  goToDetail: function(e) {
    const id = e.currentTarget.dataset.id
    wx.navigateTo({ url: `/pages/detail/detail?id=${id}` })
  }
})