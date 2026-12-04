import os from 'node:os';
import type { NextConfig } from 'next';

// 개발 서버는 기본적으로 localhost 밖에서 온 접속의 스크립트 연결을 막는다.
// 같은 네트워크의 다른 기기에서 이 컴퓨터의 IP로 접속해도 동작하도록 이 컴퓨터의 주소들을 허용한다.
// 다른 호스트 이름으로 접속한다면 ALLOWED_DEV_ORIGINS=호스트1,호스트2 로 추가한다.
const localAddresses = Object.values(os.networkInterfaces())
  .flat()
  .filter((n) => n && n.family === 'IPv4' && !n.internal)
  .map((n) => n!.address);
const extra = (process.env.ALLOWED_DEV_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);

const config: NextConfig = {
  devIndicators: false,
  allowedDevOrigins: [...localAddresses, os.hostname(), ...extra],
};

export default config;
