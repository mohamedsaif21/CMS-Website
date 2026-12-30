import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { requireApiAdmin } from "@/lib/authorization";
import {
  mapServiceRouteError,
  parseJsonRequestBody,
  serviceJsonResponse,
} from "@/lib/services/http";
import {
  deleteAdminService,
  getAdminServiceById,
  updateAdminService,
} from "@/lib/services/repository";
import {
  serviceIdParamSchema,
  updateServiceSchema,
} from "@/validations/service";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
  await connection();

  try {
    const { error } = await requireApiAdmin();

    if (error) {
      return error;
    }

    const { id } = serviceIdParamSchema.parse(await context.params);
    const data = await getAdminServiceById(id);

    return serviceJsonResponse(data, 200);
  } catch (error) {
    unstable_rethrow(error);
    return mapServiceRouteError(error);
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  await connection();

  try {
    const { admin, error } = await requireApiAdmin();

    if (error) {
      return error;
    }

    const { id } = serviceIdParamSchema.parse(await context.params);
    const body = await parseJsonRequestBody(request);
    const input = updateServiceSchema.parse(body);
    const data = await updateAdminService(id, input, admin.id);

    return serviceJsonResponse(data, 200);
  } catch (error) {
    unstable_rethrow(error);
    return mapServiceRouteError(error);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  await connection();

  try {
    const { error } = await requireApiAdmin();

    if (error) {
      return error;
    }

    const { id } = serviceIdParamSchema.parse(await context.params);
    const data = await deleteAdminService(id);

    return serviceJsonResponse(data, 200);
  } catch (error) {
    unstable_rethrow(error);
    return mapServiceRouteError(error);
  }
}
