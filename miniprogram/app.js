App({
  onLaunch: function () {
    if (!wx.cloud) {
      console.error('请使用 2.2.3 或以上的基础库以使用云能力')
    } else {
      wx.cloud.init({
        env: 'cloud1-d5g3vwyhi5d184959', // 比如替换成 'family-report-xxxxxx'
        traceUser: true,
      })
    }
  }
})