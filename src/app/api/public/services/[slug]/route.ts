import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import {
  mapServiceRouteError,
  serviceJsonResponse,
} from "@/lib/services/http";
import { getPublicServiceBySlug } from "@/lib/services/repository";
import { serviceSlugParamSchema } from "@/validations/service";

type RouteContext = {
  params: Promise<{ slug: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
  await connection();

  try {
    const { slug } = serviceSlugParamSchema.parse(await context.params);
    const data = await getPublicServiceBySlug(slug);

    return serviceJsonResponse(data, 200);
  } catch (error) {
    unstable_rethrow(error);
    return mapServiceRouteError(error);
  }
}
