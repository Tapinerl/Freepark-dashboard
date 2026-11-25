import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getHealth, getPublishedDetail, getPublishedSpots } from './client'
import { emptyPublicResponse, publicFixture } from '../test/publicFixture'
const fetchMock = vi.fn()
beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
function respond(value: unknown, status = 200) {
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify(value), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
}
describe('public read-only API boundary', () => {
  it('uses bounded geographic pagination and validates the response', async () => {
    respond(emptyPublicResponse)
    expect((await getPublishedSpots(20, 10)).pagination.total).toBe(0)
    const [path, init] = fetchMock.mock.calls[0]
    const url = new URL(path, 'http://localhost')
    expect(url.pathname).toBe('/backend/api/parking-spots')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      lat: '60.1699',
      lon: '24.9384',
      radius: '5000',
      limit: '10',
      offset: '20',
    })
    expect(init).toMatchObject({ method: 'GET', credentials: 'omit', cache: 'no-store' })
  })
  it('never converts API failures into zero counts or fixtures', async () => {
    respond({ message: 'unavailable' }, 503)
    await expect(getPublishedSpots()).rejects.toThrow('HTTP 503')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('rejects malformed responses and unpublished records', async () => {
    respond({ ...emptyPublicResponse, data: [{ ...publicFixture, publicationStatus: 'draft' }] })
    await expect(getPublishedSpots()).rejects.toThrow('did not match')
    respond({ ...emptyPublicResponse, pagination: { limit: 10, offset: 0, total: -1 } })
    await expect(getPublishedSpots()).rejects.toThrow('did not match')
  })
  it('reports connection errors honestly', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('network error'))
    await expect(getHealth()).rejects.toThrow('Cannot reach the public API')
  })
  it('only issues GET requests to actual public endpoints', async () => {
    respond({ status: 'ok' })
    respond(emptyPublicResponse)
    respond({ data: publicFixture })
    await getHealth()
    await getPublishedSpots()
    await getPublishedDetail(publicFixture.id)
    expect(
      fetchMock.mock.calls.every(
        ([url, init]) =>
          init.method === 'GET' && !url.includes('/admin') && !url.includes('preview'),
      ),
    ).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
  it('rejects invalid identifiers and oversized pagination before network access', () => {
    expect(() => getPublishedSpots(0, 1000)).toThrow('Invalid pagination')
    expect(() => getPublishedSpots(10001)).toThrow('Invalid pagination')
    expect(() => getPublishedDetail('../admin')).toThrow('Invalid parking identifier')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
