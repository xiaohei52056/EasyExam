const auth = require('../../utils/auth')

Page({
  data: {
    // 预留给后续真实消息/公告接口接入；当前版本无后端消息 API，不填充任何伪造数据。
    messages: []
  },

  onShow() {
    auth.requireLogin()
  }
})