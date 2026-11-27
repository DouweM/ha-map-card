import MapConfig from "./MapConfig.js";
import L from "leaflet";
import { describe, expect, it } from "@jest/globals";

describe("MapConfig", () => {
  describe("constructor", () => {
    it("mapOptions", () => {
      const mapConfig = new MapConfig({
        x: 0.1,
        y: 0.1,
        map_options: { dragging: true },
      });

      expect(mapConfig.mapOptions.dragging).toBe(true);
    });

    it("allows disabling the default tile layer", () => {
      const mapConfig = new MapConfig({
        x: 0.1,
        y: 0.1,
        tile_layer_url: "",
      });

      expect(mapConfig.tileLayer).toBeNull();
    });

    it("normalizes simple CRS", () => {
      const mapConfig = new MapConfig({
        x: 0.1,
        y: 0.1,
        map_options: { crs: "simple", minZoom: -4 },
      });

      expect(mapConfig.mapOptions.crs).toBe(L.CRS.Simple);
      expect(mapConfig.mapOptions.minZoom).toBe(-4);
    });

    it("reads bearing as a quarter turn, north up without one", () => {
      expect(new MapConfig({ x: 0.1, y: 0.1 }).bearing).toBe(0);
      expect(new MapConfig({ x: 0.1, y: 0.1, bearing: 90 }).bearing).toBe(90);
      expect(new MapConfig({ x: 0.1, y: 0.1, bearing: -90 }).bearing).toBe(270);
    });

    it("shows each entity's hover tooltip unless the entity or the card turns it off", () => {
      const ids = (c) => new MapConfig(c).entities.map(e => [e.id, e.showTooltip]);
      expect(ids({ entities: ["a", { entity: "b", tooltip: false }] })).toEqual([["a", true], ["b", false]]);
      expect(ids({ tooltip: false, entities: ["a", { entity: "b", tooltip: true }] })).toEqual([["a", false], ["b", true]]);
    });

    it("is empty, not an error, when neither a [X, Y], an entity or a focus entity is given", () => {
      expect(new MapConfig({}).isEmpty).toBe(true);
      expect(new MapConfig({ x: 0.1, y: 0.1 }).isEmpty).toBe(false);
      expect(new MapConfig({ entities: ["zone.home"] }).isEmpty).toBe(false);
      expect(new MapConfig({ focus_entity: "zone.home" }).isEmpty).toBe(false);
    });

  });
});
