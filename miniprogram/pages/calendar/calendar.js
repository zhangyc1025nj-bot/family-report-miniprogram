
const { syncTabBar } = require('../../utils/tab-bar')

Page({
  data: {
    year: 2024,
    month: 1,
    days: [],
    allReports: [],
    allEvents: [],
    allShipping: [],
    selectedDay: null,
    selectedDateLabel: '',
    selectedDayItems: [],
    upcomingEvents: [],
    activeUpcomingIndex: 0,
    upcomingCardWidth: 0,
    upcomingScrollLeft: 0,
    familyId: ''
  },

  onLoad: function () {
    const now = new Date()
    this.setData({ year: now.getFullYear(), month: now.getMonth() + 1 })
    this.generateCalendar()
  },

  onShow: function () {
    syncTabBar(this)
    this.loadMonthData()
  },

  goToEvents: function () {
    wx.navigateTo({ url: '/pages/events/events' })
  },

  loadMonthData: function () {
    const year = this.data.year
    const month = this.data.month
    const start = new Date(year, month - 1, 1)
    const end = new Date(year, month, 1)

    wx.showLoading({ title: '加载中...' })
    wx.cloud.callFunction({ name: 'getUserOpenId' }).then(openRes => {
      const openid = openRes.result && openRes.result.openid
      if (!openid) throw new Error('无法识别当前微信用户')
      return wx.cloud.callFunction({ name: 'familyAccess', data: { action: 'context', familyId: wx.getStorageSync('myFamilyId') || '' } }).then(contextResponse => {
        const membership = contextResponse && contextResponse.result
        if (!membership || !membership.success) throw new Error((membership && membership.message) || '读取家庭失败')
        const familyId = membership.familyId || ''
        if (familyId) {
          wx.setStorageSync('myFamilyId', familyId)
          wx.setStorageSync('myFamilyOpenid', openid)
        }
        this.setData({ familyId })
        if (!familyId) return { data: { reports: [], events: [], shipping: [], planner: [] } }
        return wx.cloud.callFunction({ name: 'familyRecords', data: { action: 'getCalendarData', year, month } }).then(response => {
          const result = response && response.result
          if (!result || !result.success) throw new Error((result && result.message) || '读取日历数据失败')
          return { data: result }
        })
      })
    }).then(response => {
      wx.hideLoading()
      const result = response.data || {}
      const plannerShips = (result.planner || []).map(item => Object.assign({}, item, { date: item.deliveryDate, name: item.title, count: item.quantity }))
      const shipping = (result.shipping || []).concat(plannerShips)
      this.setData({
        allReports: result.reports || [],
        allEvents: result.events || [],
        allShipping: shipping
      })
      this.generateCalendar()
      this.updateSelectedDayItems()
      this.calculateUpcomingEvents()
    }).catch(err => {
      wx.hideLoading()
      console.error(err)
      wx.showToast({ title: '读取家庭日历失败', icon: 'none' })
    })
  },

  generateCalendar: function () {
    const { year, month, allReports, allEvents, allShipping } = this.data
    const daysInMonth = new Date(year, month, 0).getDate()
    const firstDayIndex = new Date(year, month - 1, 1).getDay() 

    let daysArray = []
    for (let i = 0; i < firstDayIndex; i++) {
      daysArray.push({ empty: true, index: 'empty-' + i })
    }

    for (let i = 1; i <= daysInMonth; i++) {
      const isDayInMonth = value => {
        const date = this.parseCalendarDate(value)
        return !!date && date.getFullYear() === year && date.getMonth() + 1 === month && date.getDate() === i
      }
      const hasReport = allReports.some(report => isDayInMonth(report.createTime))
      const hasEvent = allEvents.some(event => {
        return isDayInMonth(event.date || event.eventDate)
      })
      const hasShipping = allShipping.some(item => isDayInMonth(item.date || item.deliveryDate))

      daysArray.push({
        day: i,
        empty: false,
        hasReport: hasReport,
        hasEvent: hasEvent,
        hasShipping: hasShipping,
        index: 'day-' + i
      })
    }
    this.setData({ days: daysArray })
  },

  calculateUpcomingEvents: function () {
    const anchorDate = this.data.selectedDay
      ? new Date(this.data.year, this.data.month - 1, Number(this.data.selectedDay))
      : new Date()
    anchorDate.setHours(0, 0, 0, 0)
    const toCard = (record, dateValue, kind, title, icon, subtitle) => {
      const date = this.parseCalendarDate(dateValue)
      if (!date) return null
      const daysLeft = Math.round((date.getTime() - anchorDate.getTime()) / 86400000)
      if (daysLeft < 0 || daysLeft > 7) return null
      return {
        _id: `${kind}_${record._id}`,
        kind,
        title,
        subtitle,
        dateStr: `${date.getMonth() + 1}月${date.getDate()}日`,
        daysLeft,
        sortTime: date.getTime(),
        icon
      }
    }

    const eventCards = this.data.allEvents.map(event => {
      const title = event.title || event.name || '重要事件'
      const inferredFlight = /飞|航班|机票|登机|起飞/.test(title)
      const isFlight = event.eventType
        ? (event.eventType === 'flight' || event.eventType === '航班')
        : inferredFlight
      return toCard(
        event,
        event.date || event.eventDate,
        isFlight ? 'flight' : 'other',
        title,
        isFlight ? '/images/icons/plane-takeoff.png' : '/images/icons/star.png',
        isFlight ? '航班' : '其他'
      )
    }).filter(Boolean)

    const shippingCards = this.data.allShipping.map(item => toCard(
      item,
      item.date || item.deliveryDate,
      'shipping',
      item.name || item.title || '海运物品',
      '/images/icons/package-arrow-bend-up-left.png',
      '海运清单'
    )).filter(Boolean)

    const upcomingEvents = eventCards.concat(shippingCards).sort((a, b) => a.sortTime - b.sortTime)
    this.setData({ upcomingEvents, activeUpcomingIndex: 0, upcomingScrollLeft: 0 }, () => {
      if (!upcomingEvents.length) return
      wx.createSelectorQuery().in(this).select('.upcoming-scroll').boundingClientRect(rect => {
        if (rect && rect.width) this.setData({ upcomingCardWidth: rect.width })
      }).exec()
    })
  },

  onUpcomingScroll: function (e) {
    const width = this.data.upcomingCardWidth
    if (!width) return
    const index = Math.round(e.detail.scrollLeft / width)
    if (index !== this.data.activeUpcomingIndex) this.setData({ activeUpcomingIndex: index })
  },

  goToUpcomingCard: function (e) {
    const index = Number(e.currentTarget.dataset.index)
    const width = this.data.upcomingCardWidth
    if (!width) return
    this.setData({ activeUpcomingIndex: index, upcomingScrollLeft: index * width })
  },

  selectDay: function (e) {
    const day = Number(e.currentTarget.dataset.day)
    this.setData({
      selectedDay: day,
      selectedDateLabel: `${this.data.month}月${day}日`
    }, () => {
      this.updateSelectedDayItems()
      this.calculateUpcomingEvents()
    })
  },

  parseCalendarDate: function (value) {
    if (!value) return null
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
      const parts = value.slice(0, 10).split('-').map(Number)
      return new Date(parts[0], parts[1] - 1, parts[2])
    }
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return null
    return new Date(date.getFullYear(), date.getMonth(), date.getDate())
  },

  updateSelectedDayItems: function () {
    const day = Number(this.data.selectedDay)
    if (!day) return this.setData({ selectedDayItems: [] })

    const sameSelectedDate = value => {
      const date = this.parseCalendarDate(value)
      return !!date && date.getFullYear() === this.data.year &&
        date.getMonth() + 1 === this.data.month && date.getDate() === day
    }

    const eventItems = this.data.allEvents.filter(event =>
      sameSelectedDate(event.date || event.eventDate)
    ).map(event => {
      const title = event.title || event.name || '重要事件'
      const inferredFlight = /飞|航班|机票|登机|起飞/.test(title)
      const isFlight = event.eventType
        ? (event.eventType === 'flight' || event.eventType === '航班')
        : inferredFlight
      return {
        _id: `event_${event._id}`,
        title,
        subtitle: `重要事件 · ${isFlight ? '航班' : '其他'}`,
        icon: isFlight ? '/images/icons/plane-takeoff.png' : '/images/icons/star.png',
        sortOrder: 0
      }
    })

    const shippingItems = this.data.allShipping.filter(item =>
      sameSelectedDate(item.date || item.deliveryDate)
    ).map(item => {
      const title = item.name || item.title || '海运物品'
      const detailParts = ['预计送达']
      if (item.category) detailParts.push(item.category)
      const count = item.count || item.quantity
      if (count) detailParts.push(`${count}件`)
      return {
        _id: `shipping_${item._id}`,
        title,
        subtitle: detailParts.join(' · '),
        icon: '/images/icons/package-arrow-bend-up-left.png',
        sortOrder: 1
      }
    })

    const selectedDayItems = eventItems.concat(shippingItems)
      .sort((a, b) => a.sortOrder - b.sortOrder)
    this.setData({ selectedDayItems })
  }

})
