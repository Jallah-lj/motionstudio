import { describe, expect, it } from 'vitest'
import { createProject } from '../../src/engine/project-factory'
import type { Project, VideoAsset } from '../../src/engine/types'
import { holdMedia } from '../../src/media/media-library'
import { packProject, unpackProject } from '../../src/services/project-container'
import { loadPortable, serializePortable } from '../../src/services/portable-project'

const asset = (id: string, size: number): VideoAsset => ({ id, name: id, mimeType: 'video/mp4', width: 10, height: 10, durationSeconds: 1, hasSound: false, size })

describe('project files', () => {
  it('stay plain text without videos', async () => {
    const project = createProject({ name: 'Plain' })
    expect(JSON.parse(await packProject(project).text())).toMatchObject({ name: 'Plain' })
  })

  it('carry their videos and open again', async () => {
    holdMedia('a', new Blob(['first video'], { type: 'video/mp4' }))
    holdMedia('b', new Blob(['second'], { type: 'video/mp4' }))
    const project: Project = { ...createProject({ name: 'Film' }), videoAssets: [asset('a', 11), asset('b', 6)] }
    const result = await unpackProject(packProject(project))
    expect(result).toMatchObject({ ok: true, project: { name: 'Film', videoAssets: [{ id: 'a' }, { id: 'b' }] } })
  })

  it('report damaged files instead of failing', async () => {
    holdMedia('a', new Blob(['first video'], { type: 'video/mp4' }))
    const packed = packProject({ ...createProject(), videoAssets: [asset('a', 11)] })
    expect(await unpackProject(packed.slice(0, 40))).toMatchObject({ ok: false })
    expect(await unpackProject(new Blob(['MSTUDIO2\xff\xff\xff\xff']))).toMatchObject({ ok: false })
  })

  it('are only put in the cloud when they fit', async () => {
    holdMedia('big', new Blob(['x'.repeat(5000)], { type: 'video/mp4' }))
    const project = { ...createProject(), videoAssets: [asset('big', 5000)] }
    expect(await serializePortable(project, 4000)).toBeNull()
    expect(await serializePortable(project, 40_000)).toContain('data:video/mp4;base64,')
    expect(await loadPortable((await serializePortable(project, 40_000))!, false)).toMatchObject({ ok: true, project: { videoAssets: [{ id: 'big', size: 5000 }] } })
  })
})
