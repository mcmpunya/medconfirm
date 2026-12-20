import { NextResponse } from "next/server";
import { withApiKey } from "@/lib/api-v1";
import { prisma } from "@/lib/db";

export async function GET(req: Request): Promise<NextResponse> {
  return withApiKey(req, "med:read", async (auth) => {
    const user = await prisma.user.findUnique({ where: { id: auth.userId } });
    if (!user) {
      // Linked user row vanished (should not happen): uniform 401.
      return NextResponse.json(
        { error: { code: "unauthorized", message: "Invalid or revoked API key." } },
        { status: 401 },
      );
    }
    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        image: user.image,
        timezone: user.timezone,
        createdAt: user.createdAt.toISOString(),
      },
      auth: {
        method: "api_key",
        keyPrefix: auth.keyPrefix,
        deviceId: auth.deviceId,
        deviceName: auth.deviceName,
        scopes: auth.scopes,
      },
    });
  });
}
