import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import DashboardView from '../views/DashboardView.vue'
import LoginView from '../views/LoginView.vue'
import SubjectView from '../views/SubjectView.vue'
import QuestionView from '../views/QuestionView.vue'
import PaperView from '../views/PaperView.vue'
import ExamView from '../views/ExamView.vue'
import GradesView from '../views/GradesView.vue'
import GradingWorkbenchView from '../views/GradingWorkbenchView.vue'
import GradingRecordsView from '../views/GradingRecordsView.vue'
import GradingDetailView from '../views/GradingDetailView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/login',
      name: 'login',
      component: LoginView,
      meta: { title: '教师登录', public: true }
    },
    {
      path: '/',
      name: 'dashboard',
      component: DashboardView,
      meta: { title: '教师工作台' }
    },
    {
      path: '/subjects',
      name: 'subjects',
      component: SubjectView,
      meta: { title: '课程管理' }
    },
    {
      path: '/questions',
      name: 'questions',
      component: QuestionView,
      meta: { title: '题库管理' }
    },
    {
      path: '/papers',
      name: 'papers',
      component: PaperView,
      meta: { title: '试卷管理' }
    },
    {
      path: '/exams',
      name: 'exams',
      component: ExamView,
      meta: { title: '考试管理' }
    },
    {
      path: '/grading',
      name: 'grading-workbench',
      component: GradingWorkbenchView,
      meta: { title: '人工阅卷工作台' }
    },
    {
      path: '/grading/exams/:examId/records',
      name: 'grading-records',
      component: GradingRecordsView,
      meta: { title: '学生答卷管理' }
    },
    {
      path: '/grading/exams/:examId/publish',
      name: 'grading-publish',
      component: GradingRecordsView,
      meta: { title: '成绩发布中心', publishMode: true }
    },
    {
      path: '/grading/records/:recordId',
      name: 'grading-detail',
      component: GradingDetailView,
      meta: { title: '逐题阅卷' }
    },
    {
      path: '/grades',
      name: 'grades',
      component: GradesView,
      meta: { title: '成绩管理' }
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/'
    }
  ]
})

router.beforeEach(async (to) => {
  const auth = useAuthStore()

  if (to.meta.public) {
    if (auth.isAuthenticated && to.name === 'login') {
      return { name: 'dashboard' }
    }
    return true
  }

  if (!auth.isAuthenticated) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }

  if (!auth.user) {
    try {
      await auth.fetchMe()
    } catch {
      return { name: 'login', query: { redirect: to.fullPath } }
    }
  }

  if (auth.user?.role !== 'TEACHER') {
    auth.clearSession()
    return { name: 'login' }
  }

  return true
})

router.afterEach((to) => {
  document.title = `${to.meta.title || '考易通'} · 考易通 EasyExam`
})

export default router
