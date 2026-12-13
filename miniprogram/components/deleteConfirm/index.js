Component({
  data: {
    visible: false,
    title: '确认删除？',
    content: ''
  },

  methods: {
    open: function (options) {
      this.setData({
        visible: true,
        title: options.title || '确认删除？',
        content: options.content || ''
      })
    },

    close: function () {
      this.setData({ visible: false })
    },

    preventTouch: function () {},

    onCancel: function () {
      this.triggerEvent('cancel')
    },

    onConfirm: function () {
      this.triggerEvent('confirm')
    }
  }
})
