import { get } from "@/api/services/http-client";

export function listSamplers() {
  return get("/api/samplers", { status: "active" });
}

export function listActiveSamplers(orchardId) {
  return get("/api/samplers", orchardId ? { status: "active", orchard_id: orchardId } : { status: "active" });
}

export function listOrchards() {
  return get("/api/orchards");
}

export function listProducers() {
  return get("/api/producers");
}

export function listSpecies(orchardId) {
  return get("/api/species", orchardId ? { orchard_id: orchardId } : undefined);
}

export function listVarieties(orchardId) {
  return get("/api/varieties", orchardId ? { orchard_id: orchardId } : undefined);
}

export function listSampleTypes() {
  return get("/api/sample-types");
}
