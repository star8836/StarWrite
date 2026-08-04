import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'StarWrite',
    short_name: 'StarWrite',
    description: '记录灵感、分享创作，与有趣的人交流。',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#f7f6f1',
    theme_color: '#f7f6f1',
    orientation: 'any',
    lang: 'zh-CN',
    categories: ['productivity', 'social', 'lifestyle'],
    icons: [
      {
        src: '/icon-star-v2-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icon-star-v2-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icon-star-v2-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    shortcuts: [
      {
        name: '开始创作',
        short_name: '创作',
        description: '新建一篇文章',
        url: '/editor/new',
        icons: [{ src: '/icon-star-v2-192.png', sizes: '192x192' }],
      },
      {
        name: '我的聊天',
        short_name: '聊天',
        description: '查看聊天消息',
        url: '/chats',
        icons: [{ src: '/icon-star-v2-192.png', sizes: '192x192' }],
      },
    ],
  };
}
