import apiHandler, { type ApiRequest } from "@/shared/client/http";
import { legacyServerApiPrefix } from "@/shared/config/env";
import { genericResponse } from "@/shared/lib/api-response";

import type { AdminGroup, AdminUser } from "../domain/admin";

const server = `${legacyServerApiPrefix}api/v1`;
export async function GetUsers(): Promise<genericResponse<{ users: AdminUser[] }>> {
  try {
    const request: ApiRequest = {
      endpoint: `${server}/admins/users`,
      method: "GET",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
      },
      credentials: "include",
    };
    return await apiHandler(request);
  } catch (error) {
    console.error("Error in GetUsers:", error);
    throw new Error("Failed to fetch users");
  }
}
export async function GetGroups(): Promise<genericResponse<{ groups: AdminGroup[] }>> {
  const request: ApiRequest = {
    endpoint: `${server}/groups`,
    method: "GET",
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include",
  };
  const response = await apiHandler(request);
  return response;
}
export async function BanandUnban(id: string): Promise<genericResponse<{ message: string }>> {
  const request: ApiRequest = {
    endpoint: `${server}/admins/${id}`,
    method: "PATCH",
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include",
  };
  const response = await apiHandler(request);
  return response;
}
export async function FilterandRemovefilter(
  id: string,
): Promise<genericResponse<{ message: string }>> {
  const request: ApiRequest = {
    endpoint: `${server}/admins/${id}`,
    method: "POST",
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include",
  };
  const response = await apiHandler(request);
  return response;
}
