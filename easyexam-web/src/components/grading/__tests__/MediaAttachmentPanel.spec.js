import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import MediaAttachmentPanel from '../MediaAttachmentPanel.vue'
import * as gradeApi from '../../../api/grades'

vi.mock('../../../api/grades', () => ({
  getGradingAttachment: vi.fn()
}))

const mounted = []

async function settle() {
  await flushPromises()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await flushPromises()
}

function mountPanel(attachments) {
  const wrapper = mount(MediaAttachmentPanel, {
    props: { attachments },
    global: { plugins: [ElementPlus] },
    attachTo: document.body
  })
  mounted.push(wrapper)
  return wrapper
}

describe('MediaAttachmentPanel 授权附件加载', () => {
  const originalCreate = URL.createObjectURL
  const originalRevoke = URL.revokeObjectURL

  beforeEach(() => {
    gradeApi.getGradingAttachment.mockReset()
    URL.createObjectURL = vi.fn(() => `blob:mock-${gradeApi.getGradingAttachment.mock.calls.length}`)
    URL.revokeObjectURL = vi.fn()
  })

  afterEach(() => {
    while (mounted.length) {
      mounted.pop().unmount()
    }
    URL.createObjectURL = originalCreate
    URL.revokeObjectURL = originalRevoke
    vi.restoreAllMocks()
  })

  it('没有附件时展示明确空状态，不调用附件接口', async () => {
    const wrapper = mountPanel([])
    await settle()
    expect(wrapper.find('[data-testid="attachments-empty"]').text()).toContain('学生未上传附件')
    expect(gradeApi.getGradingAttachment).not.toHaveBeenCalled()
  })

  it('加载图片、音频、视频与文档附件，并释放 ObjectURL', async () => {
    gradeApi.getGradingAttachment.mockImplementation((fileKey) => Promise.resolve({
      data: new Blob([fileKey], { type: 'application/octet-stream' })
    }))
    const wrapper = mountPanel([
      { fileKey: 'fk-img', kind: 'IMAGE', originalName: '答案截图.png', contentType: 'image/png', sizeBytes: 2048 },
      { fileKey: 'fk-audio', kind: 'AUDIO', originalName: '口播.m4a', contentType: 'audio/mp4', sizeBytes: 4096 },
      { fileKey: 'fk-video', kind: 'VIDEO', originalName: '演示.mp4', contentType: 'video/mp4', sizeBytes: 10240 },
      { fileKey: 'fk-doc', kind: 'DOC', originalName: '报告.pdf', contentType: 'application/pdf', sizeBytes: 1024 }
    ])
    await settle()
    expect(gradeApi.getGradingAttachment).toHaveBeenCalledTimes(4)
    expect(gradeApi.getGradingAttachment).toHaveBeenCalledWith('fk-img')
    expect(wrapper.findAll('[data-testid="attachment-item"]')).toHaveLength(4)
    expect(wrapper.find('[data-testid="attachment-image"]').attributes('src')).toContain('blob:mock-')
    expect(wrapper.find('[data-testid="attachment-audio"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="attachment-video"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="attachment-download"]').text()).toContain('下载文档')
    expect(wrapper.text()).toContain('报告.pdf')

    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    await wrapper.find('[data-testid="attachment-download"]').trigger('click')
    expect(clickSpy).toHaveBeenCalledTimes(1)
    wrapper.unmount()
    mounted.pop()
    expect(URL.revokeObjectURL).toHaveBeenCalled()
  })

  it('附件加载失败显示具体错误并支持重新加载', async () => {
    gradeApi.getGradingAttachment
      .mockRejectedValueOnce(new Error('无权限访问该附件'))
      .mockResolvedValueOnce({ data: new Blob(['ok'], { type: 'image/png' }) })
    const wrapper = mountPanel([
      { fileKey: 'fk-denied', kind: 'IMAGE', originalName: '隔离附件.png', contentType: 'image/png', sizeBytes: 512 }
    ])
    await settle()
    const errorNode = wrapper.find('[data-testid="attachment-error"]')
    expect(errorNode.exists()).toBe(true)
    expect(errorNode.text()).toContain('附件加载失败：无权限访问该附件')

    const retryButton = errorNode.findAll('button').find((button) => button.text().includes('重新加载'))
    expect(retryButton).toBeTruthy()
    await retryButton.trigger('click')
    await settle()
    expect(gradeApi.getGradingAttachment).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[data-testid="attachment-error"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="attachment-image"]').exists()).toBe(true)
  })
})