import { createRouter, createWebHistory } from 'vue-router'
import DashboardView from '../views/DashboardView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'dashboard',
      component: DashboardView,
      meta: { title: '系统状态' }
    }
  ]
})

router.afterEach((to) => {
  document.title = `${to.meta.title || '考易通'} · 考易通 EasyExam`
})

export default router
