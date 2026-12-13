function syncTabBar(page) {
  if (!page || typeof page.getTabBar !== 'function') return
  const tabBar = page.getTabBar()
  if (!tabBar || !Array.isArray(tabBar.data && tabBar.data.list)) return
  const pages = getCurrentPages()
  const currentPage = pages[pages.length - 1]
  const route = String(currentPage && currentPage.route || '').replace(/^\/+/, '').split('?')[0]
  const selected = tabBar.data.list.findIndex(item => item.pagePath === route)
  if (selected >= 0 && tabBar.data.selected !== selected) tabBar.setData({ selected })
}

module.exports = { syncTabBar }
