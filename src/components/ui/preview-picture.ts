/** Size of the library's live previews of transitions and effects. */
export const PREVIEW_AREA = { x: 0, y: 0, width: 240, height: 150 }

const pictures = new Map<string, Promise<HTMLCanvasElement>>()

/** A picture cut to the size of the preview, once for all previews. */
export function preparedPicture(url: string): Promise<HTMLCanvasElement> {
  let picture = pictures.get(url)
  if (!picture) {
    picture = new Promise((resolve, reject) => {
      const { width, height } = PREVIEW_AREA
      const image = new Image()
      image.onload = () => {
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const scale = Math.max(width / image.width, height / image.height)
        canvas.getContext('2d')?.drawImage(image, (width - image.width * scale) / 2, (height - image.height * scale) / 2, image.width * scale, image.height * scale)
        resolve(canvas)
      }
      image.onerror = reject
      image.src = url
    })
    pictures.set(url, picture)
    picture.catch(() => pictures.delete(url))
  }
  return picture
}
