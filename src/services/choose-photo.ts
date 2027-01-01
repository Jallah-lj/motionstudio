import { MEDIA_ACCEPT_ATTRIBUTE } from './media-import'
import { replacePhotos } from './replace-photos'

/** Lets the user choose a photo or video for a place in the picture. */
export function choosePhotoFor(layerId: string): void {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = MEDIA_ACCEPT_ATTRIBUTE
  input.onchange = () => {
    if (input.files?.length) void replacePhotos([layerId], [...input.files])
  }
  input.click()
}
