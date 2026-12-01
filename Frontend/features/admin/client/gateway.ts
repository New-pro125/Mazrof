import { clientFetch } from "@/shared/client/http";
import { genericResponse } from "@/shared/lib/api-response";

import type { AdminGroup, AdminUser } from "../domain/admin";

const basePath = "/api/v1";
export async function GetUsers(): Promise<genericResponse<{ users: AdminUser[] }>> {
  try {
    const data = await clientFetch<{ users: AdminUser[] }>(`${basePath}/admins/users`, {
      method: "GET",
      cache: "no-store",
    });
    return { status: "success", data };
  } catch (error) {
    console.error("Error in GetUsers:", error);
    return {
      status: "error",
      message: error instanceof Error ? error.message : "Failed to fetch users",
      stack: "string",
      error: { statusCode: 500, status: "error", isOperational: true },
    };
  }
}
export async function GetGroups(): Promise<genericResponse<{ groups: AdminGroup[] }>> {
  try {
    const data = await clientFetch<{ groups: AdminGroup[] }>(`${basePath}/groups`, {
      method: "GET",
      cache: "no-store",
    });
    return { status: "success", data };
  } catch (error) {
    console.error("Error in GetGroups:", error);
    return {
      status: "error",
      message: error instanceof Error ? error.message : "Failed to fetch groups",
      stack: "string",
      error: { statusCode: 500, status: "error", isOperational: true },
    };
  }
}
export async function BanandUnban(id: string): Promise<genericResponse<{ message: string }>> {
  try {
    const data = await clientFetch<{ message: string }>(`${basePath}/admins/${id}`, {
      method: "PATCH",
      cache: "no-store",
    });
    return { status: "success", data };
  } catch (error) {
    console.error("Error in BanandUnban:", error);
    return {
      status: "error",
      message: error instanceof Error ? error.message : "Failed to ban/unban user",
      stack: "string",
      error: { statusCode: 500, status: "error", isOperational: true },
    };
  }
}
export async function FilterandRemovefilter(
  id: string,
): Promise<genericResponse<{ message: string }>> {
  try {
    const data = await clientFetch<{ message: string }>(`${basePath}/admins/${id}`, {
      method: "POST",
      cache: "no-store",
    });
    return { status: "success", data };
  } catch (error) {
    console.error("Error in FilterandRemovefilter:", error);
    return {
      status: "error",
      message: error instanceof Error ? error.message : "Failed to filter/unfilter group",
      stack: "string",
      error: { statusCode: 500, status: "error", isOperational: true },
    };
  }
}
