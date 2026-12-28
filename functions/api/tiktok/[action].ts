import { handleTikTok } from '../../../server/tiktok'
import type { TikTokEnvironment } from '../../../server/tiktok'

export const onRequest = ({ request, env }: { request: Request; env: TikTokEnvironment }) => handleTikTok(request, env)
