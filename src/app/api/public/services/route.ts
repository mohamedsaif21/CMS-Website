import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import {
  mapServiceRouteError,
  serviceJsonResponse,
} from "@/lib/services/http";
import { listPublicServices } from "@/lib/services/repository";
import { parsePublicServiceQuery } from "@/validations/service";

export async function GET(request: Request) {
  await connection();

  try {
    const query = parsePublicServiceQuery(
      new URL(request.url).searchParams
    );
    const data = await listPublicServices(query);

    return serviceJsonResponse(data, 200);
  } catch (error) {
    unstable_rethrow(error);
    return mapServiceRouteError(error);
  }
}
