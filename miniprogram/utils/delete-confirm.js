function openDeleteConfirm(page, options, action) {
  const dialog = page.selectComponent('#delete-confirm')
  if (!dialog) {
    wx.showToast({ title: '删除确认框暂不可用', icon: 'none' })
    return
  }
  page._pendingDeleteAction = action
  dialog.open(options || {})
}

function cancelDeleteConfirm(page) {
  page._pendingDeleteAction = null
  const dialog = page.selectComponent('#delete-confirm')
  if (dialog) dialog.close()
}

function confirmDeleteAction(page) {
  const action = page._pendingDeleteAction
  page._pendingDeleteAction = null
  const dialog = page.selectComponent('#delete-confirm')
  if (dialog) dialog.close()
  if (typeof action === 'function') action()
}

module.exports = {
  openDeleteConfirm,
  cancelDeleteConfirm,
  confirmDeleteAction
}
