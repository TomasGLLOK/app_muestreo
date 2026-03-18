import { del, get, post } from "@/api/services/http-client";

export function listSamplingRequests() {
  return get("/api/sampling-requests", { sort: "-scheduled_date" });
}

export function createSamplingRequest(payload) {
  return post("/api/sampling-requests", payload);
}

export function getSamplingRequestById(id) {
  return get(`/api/sampling-requests/${id}`);
}

export function reassignSamplingRequestSampler(id, samplerId) {
  return post(`/api/sampling-requests/${id}/reassign-sampler`, { sampler_id: samplerId });
}

export function deleteSamplingRequest(id) {
  return del(`/api/sampling-requests/${id}`);
}
