import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json({
    maintenance: process.env.MAINTENANCE_MODE === 'true',
    minimumBuildVersion: {
      ios: Number(process.env.IOS_MINIMUM_BUILD_VERSION || 1),
      android: Number(process.env.ANDROID_MINIMUM_BUILD_VERSION || 1),
    },
    latestBuildVersion: {
      ios: Number(process.env.IOS_LATEST_BUILD_VERSION || 1),
      android: Number(process.env.ANDROID_LATEST_BUILD_VERSION || 1),
    },
    status: 'ok',
  });
}
