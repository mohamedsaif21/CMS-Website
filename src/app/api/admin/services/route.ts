import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { requireApiAdmin } from "@/lib/authorization";
import {
  mapServiceRouteError,
  parseJsonRequestBody,
  serviceJsonResponse,
} from "@/lib/services/http";
import {
  createAdminService,
  listAdminServices,
} from "@/lib/services/repository";
import {
  createServiceSchema,
  parseAdminServiceQuery,
} from "@/validations/service";

export async function GET(request: Request) {
  await connection();

  try {
    const { error } = await requireApiAdmin();

    if (error) {
      return error;
    }

    const query = parseAdminServiceQuery(
      new URL(request.url).searchParams
    );
    const data = await listAdminServices(query);

    return serviceJsonResponse(data, 200);
  } catch (error) {
    unstable_rethrow(error);
    return mapServiceRouteError(error);
  }
}

export async function POST(request: Request) {
  await connection();

  try {
    const { admin, error } = await requireApiAdmin();

    if (error) {
      return error;
    }

    const body = await parseJsonRequestBody(request);
    const input = createServiceSchema.parse(body);
    const data = await createAdminService(input, admin.id);

    return serviceJsonResponse(data, 201);
  } catch (error) {
    unstable_rethrow(error);
    return mapServiceRouteError(error);
  }
}
