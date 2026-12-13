const db = wx.cloud.database()
const { openDeleteConfirm, cancelDeleteConfirm, confirmDeleteAction } = require('../../utils/delete-confirm')

Page({
  data: { familyId: '', openid: '', editorName: '', tab: 'events', events: [], items: [], showForm: false, form: {}, editingId: '', eventTypes: ['航班', '考试', '纪念日'] },

  onLoad(options) {
    if (options && options.tab) this.setData({ tab: options.tab === 'shipment' ? 'shipment' : 'events' })
  },
  onShow() { this.loadIdentity() },
  onPullDownRefresh() { this.loadData().finally(() => wx.stopPullDownRefresh()) },

  loadIdentity() {
    const editorName = wx.getStorageSync('myNickName') || ''
    wx.cloud.callFunction({ name: 'getUserOpenId' }).then(r => {
      const openid = r.result && r.result.openid
      if (!openid) throw new Error('无法识别当前微信用户')
      return db.collection('family_members').where({ openid }).get().then(res => {
        const familyId = res.data.length ? res.data[0].familyId : ''
        this.setData({ openid, familyId, editorName })
        if (!familyId) wx.showModal({ title:'还没有加入家庭', content:'请先到“家人”页面创建家庭或加入家庭。家庭成员加入后即可共同维护计划和海运清单。', showCancel:false })
        else this.loadData()
      })
    }).catch(err => { console.error(err); wx.showToast({ title:'读取家庭信息失败', icon:'none' }) })
  },

  loadData() {
    const familyId = this.data.familyId
    if (!familyId) return Promise.resolve()
    wx.showLoading({ title:'同步中...' })
    return Promise.all([
      db.collection('events').where({ familyId }).orderBy('eventDate','asc').get(),
      db.collection('family_planner').where({ familyId, kind:'shipment' }).orderBy('updatedAt','desc').get()
    ]).then(([events, items]) => {
      const eventRows = (events.data || []).map(event => Object.assign({}, event, { kind:'event', deliveryDate:event.eventDate || '' }))
      this.setData({ events:eventRows, items:items.data || [] })
    }).catch(err => { console.error(err); wx.showToast({ title:'同步失败，请确认已创建 events 和 family_planner 集合', icon:'none' }) })
      .finally(() => wx.hideLoading())
  },

  switchTab(e) { this.setData({ tab:e.currentTarget.dataset.tab }) },
  openForm() { this.setData({ showForm:true, editingId:'', form:{ kind:this.data.tab === 'events' ? 'event':'shipment', title:'', category:'', quantity:1, deliveryDate:'', address:'', eventType:'航班' } }) },
  editItem(e) { const item = e.currentTarget.dataset.item; this.setData({ showForm:true, editingId:item._id, form:{ kind:item.kind, title:item.title || '', category:item.category || '', quantity:item.quantity || 1, deliveryDate:item.deliveryDate || '', address:item.address || '', eventType:item.eventType || '航班' } }) },
  closeForm() { this.setData({ showForm:false }) },
  input(e) { this.setData({ [`form.${e.currentTarget.dataset.field}`]:e.detail.value }) },
  dateChange(e) { this.setData({ 'form.deliveryDate':e.detail.value }) },
  eventTypeChange(e) { this.setData({ 'form.eventType':this.data.eventTypes[e.detail.value] }) },

  saveItem() {
    const f = this.data.form
    if (!f.title || !f.title.trim()) { wx.showToast({ title:f.kind === 'event' ? '请填写事件名称':'请填写物品名称', icon:'none' }); return }
    if (f.kind === 'event' && !f.deliveryDate) { wx.showToast({ title:'请选择事件日期', icon:'none' }); return }
    const now = new Date()
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    if (f.kind === 'event' && f.deliveryDate < today) { wx.showToast({ title:'事件日期请选择今天或未来', icon:'none' }); return }
    if (!this.data.editorName) { wx.showToast({ title:'请先在“我的”设置称呼', icon:'none' }); return }
    const isEvent = f.kind === 'event'
    const collection = isEvent ? 'events' : 'family_planner'
    const data = isEvent
      ? { familyId:this.data.familyId, title:f.title.trim(), eventType:f.eventType || '航班', eventDate:f.deliveryDate, editorName:this.data.editorName, editorOpenid:this.data.openid, updatedAt:db.serverDate() }
      : { familyId:this.data.familyId, kind:'shipment', title:f.title.trim(), category:(f.category || '').trim(), quantity:Math.max(1, Number(f.quantity) || 1), deliveryDate:f.deliveryDate || '', address:(f.address || '').trim(), editorName:this.data.editorName, editorOpenid:this.data.openid, updatedAt:db.serverDate() }
    const op = this.data.editingId
      ? db.collection(collection).doc(this.data.editingId).update({ data })
      : db.collection(collection).add({ data:Object.assign(data, isEvent ? { createTime:db.serverDate() } : { packed:false, createdAt:db.serverDate() }) })
    wx.showLoading({ title:'保存中...' })
    op.then(() => { wx.hideLoading(); this.setData({ showForm:false }); wx.showToast({ title:'已同步', icon:'success' }); this.loadData() }).catch(err => { wx.hideLoading(); console.error(err); wx.showToast({ title:'保存失败，请检查集合权限', icon:'none' }) })
  },

  togglePacked(e) {
    const item = e.currentTarget.dataset.item
    db.collection('family_planner').doc(item._id).update({ data:{ packed:!item.packed, editorName:this.data.editorName, editorOpenid:this.data.openid, updatedAt:db.serverDate() } }).then(() => this.loadData()).catch(err => { console.error(err); wx.showToast({ title:'更新失败', icon:'none' }) })
  },

  deleteItem(e) {
    const id = e.currentTarget.dataset.id
    const collection = this.data.tab === 'events' ? 'events' : 'family_planner'
    openDeleteConfirm(this, { title: '删除条目', content: '确定删除这条共享记录吗？' }, () => {
      db.collection(collection).doc(id).remove().then(() => this.loadData()).catch(err => {
        console.error(err)
        wx.showToast({ title: '删除失败', icon: 'none' })
      })
    })
  },

  handleDeleteConfirm() { confirmDeleteAction(this) },
  handleDeleteCancel() { cancelDeleteConfirm(this) }
})
