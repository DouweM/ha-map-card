
import L from 'leaflet';
import { LitElement, html, css } from "lit";
import MapConfig from "../configs/MapConfig.js"
import HaHistoryService from "../services/HaHistoryService.js"
import HaDateRangeService from "../services/HaDateRangeService.js"
import HaLinkedEntityService from "../services/HaLinkedEntityService.js"
import HaMapUtilities from "../util/HaMapUtilities.js"
import Logger from "../util/Logger.js"
import HaUrlResolveService from '../services/HaUrlResolveService.js';
import TileLayersService from '../services/render/TileLayersRenderService.js';
import EntitiesRenderService from '../services/render/EntitiesRenderService.js';
import InitialViewRenderService from '../services/render/InitialViewRenderService.js';
import TileLayer from '../leaflet/TileLayer.js';
import PluginsRenderService from '../services/render/PluginsRenderService.js';
import GeoJsonRenderService from '../services/render/GeoJsonRenderService.js';
import { setSharedView } from '../services/ViewSyncStore.js';
import { createTurnedContainer, removeTurnedContainer, turnMap } from '../leaflet/Bearing.js';

export default class MapCard extends LitElement {
  static get properties() {
    return {
      hass: {},
      config: {}
    };
  }

  setupNeeded = true;
  /** @type {L.Map} */
  map;
  /** @type {ResizeObserver} */
  resizeObserver;
  /** @type {HaHistoryService} */
  historyService;
  /** @type {HaLinkedEntityService} */
  linkedEntityService;
  /** @type {HaDateRangeService} */
  dateRangeManager;
  /** @type {HaUrlResolveService} */
  urlResolver;
  /** @type {string} */
  themeMode;
  /** @type {MapConfig} */
  _config;
  /** @type {TileLayersService} */
  tileLayersService;
  /** @type {EntitiesRenderService} */
  entitiesRenderService;
  /** @type {InitialViewRenderService} */
  initialViewRenderService;
  /** @type {PluginsRenderService} */
  pluginsRenderService;
  /** @type {GeoJsonRenderService} */
  geoJsonRenderService;
  hasError = false;
  hadError = false;

  setup() {
    Logger.debug("[MapCard] Setting up map card");

    // Clean up existing map instance before reinitializing (e.g. when setConfig triggers a re-setup)
    if (this.map) {
      this._teardown();
    }
    // Nothing to place the map by yet (MapConfig.isEmpty): wait for a config
    // that has, rather than draw a map with no view.
    if (this._config.isEmpty) {
      Logger.debug("[MapCard] No entities or centre yet; waiting");
      return;
    }

    this.themeMode = this._config.themeMode;
    this.map = this._setupMap();
    // redraw the map every time it resizes
    this.resizeObserver = this._setupResizeObserver();

    // Setup core history service
    this.historyService = new HaHistoryService(this.hass);
    // Is history date range enabled?
    if (this._config.historyDateSelection) {
      this.dateRangeManager = new HaDateRangeService(this.hass);
    }
    this.tileLayersService = new TileLayersService(this.map, this._config.tileLayers, this._config.wms, this.urlResolver, this.linkedEntityService, this.dateRangeManager);
    this.entitiesRenderService = new EntitiesRenderService(this.map, this.hass, this._config.focusFollow, this._config.entities, this.linkedEntityService, this.dateRangeManager, this.historyService, this._isDarkMode(), this._config.markerGrouping);
    this.initialViewRenderService = new InitialViewRenderService(this.map, this._config, this.hass, this.entitiesRenderService);

    this.pluginsRenderService = new PluginsRenderService(this.map, this._config.plugins);
    this.geoJsonRenderService = new GeoJsonRenderService(this.map, this.hass, this._config.geojson);

    try {
      this.pluginsRenderService.setup();
      this.tileLayersService.setup();
      this.geoJsonRenderService.setup();
      this.entitiesRenderService.setup();
      this.initialViewRenderService.setup();

      this.setupNeeded = false;
      this.hasError = false;
    } catch (e) {
      this.hasError = true;
      this.hadError = true;
      Logger.error(e);
      HaMapUtilities.renderWarningOnMap(this.map, "Error found in first run, check Console");
    }
    Logger.debug("[MapCard] Map card setup complete");
  }

  firstUpdated() {
    this._watchShown();
    if (this.hass && this._isShown()) {
      this.setup();
    }
  };

  /**
   * Whether the card is laid out at all. A dashboard can hold many copies of a
   * map, each hidden by a visibility condition (display: none somewhere above
   * it) until its case comes up; building a Leaflet map, its tiles and its
   * overlays for each is most of the cost of such a view. A hidden card waits,
   * and is built when it is first shown.
   */
  _isShown() {
    return this.getClientRects().length > 0;
  }

  /** Build the map once a card that was hidden at setup time is shown. */
  _watchShown() {
    if (typeof ResizeObserver !== "function") return;
    if (!this._shownObserver) {
      this._shownObserver = new ResizeObserver(() => {
        if (this.setupNeeded && this._isShown()) {
          this.requestUpdate();
        }
      });
      this._shownObserver.observe(this);
    }
    // The element itself may be inline, which a ResizeObserver always sees as
    // 0 x 0; its ha-card is a block that gets a size when shown. On first mount
    // it only exists from firstUpdated on, which calls this again.
    const card = this.shadowRoot?.querySelector?.("ha-card");
    if (card && card !== this._shownCard) {
      this._shownObserver.observe(card);
      this._shownCard = card;
    }
  }

  render() {

    if (this.setupNeeded && this.hass && this.shadowRoot?.querySelector('#map') && this._isShown()) {
      this.setup();
    }

    if (this.map) {
      this.pluginsRenderService.render();
      this.tileLayersService.render();
      this.geoJsonRenderService.render(this.hass);
      this.entitiesRenderService.render(this.hass);
      this.initialViewRenderService.render();

      if (!this.hasError && this.hadError) {
        HaMapUtilities.removeWarningOnMap(this.map, "Error found, check Console");
        HaMapUtilities.removeWarningOnMap(this.map, "Error found in first run, check Console");
        this.hadError = false;
      }

    }

    return html`
            <link rel="stylesheet" href="/static/images/leaflet/leaflet.css">
            <link rel="stylesheet" href="https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.css">
            <link rel="stylesheet" href="https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.Default.css">
            <ha-card header="${this._config.title}">
              <div id="mapContainer" style="min-height: ${this._config.mapHeight}px">
                <div id="map" style="min-height: ${this._config.mapHeight}px">
                  <ha-icon-button
                    label='Reset focus'
                    style='${this._isDarkMode() ? "color:#ffffff;" : "color:#000000;"} position: absolute; top: 75px; left: 3px; z-index: 1;'
                    @click=${this._fitMap}
                    tabindex="0"
                  >
                    <ha-icon icon="mdi:image-filter-center-focus"></ha-icon>
                  </ha-icon-button>
                  ${this._config.markerGrouping === "cluster" ? html`
                    <ha-icon-button
                      label='Toggle grouping'
                      style='${this._isDarkMode() ? "color:#ffffff;" : "color:#000000;"} position: absolute; top: 115px; left: 3px; z-index: 1;'
                      @click=${this._toggleClustering}
                      tabindex="0"
                    >
                      <ha-icon icon="mdi:group"></ha-icon>
                    </ha-icon-button>
                  ` : ''}
                </div>
              </div>
            </ha-card>
        `;
  }

  _fitMap() {
    if (!this.map || !this.initialViewRenderService) return;
    this.initialViewRenderService.setup();
  }

  _toggleClustering() {
    this.entitiesRenderService.toggleClustering();
  }

  _setupResizeObserver() {
    if (this.resizeObserver) {
      return this.resizeObserver;
    }

    const resizeObserver = new ResizeObserver(entries => {
      for (let entry of entries) {
        if (entry.target === this.map?.getContainer()) {
          // A resize moves the map (synchronously), but nobody moved it.
          const service = this.entitiesRenderService;
          const was = service?._isAutoFitting;
          if (service) service._isAutoFitting = true;
          try {
            this.map?.invalidateSize();
          } finally {
            if (service) service._isAutoFitting = was;
          }
        }
      }
    });

    resizeObserver.observe(this.map.getContainer());
    return resizeObserver;
  }

  /** @returns {L.Map} Leaflet Map */
  _setupMap() {
    // Manages watching external entities.
    this.linkedEntityService = new HaLinkedEntityService(this.hass);
    this.urlResolver = new HaUrlResolveService(this.hass, this.linkedEntityService);

    L.Icon.Default.imagePath = "/static/images/leaflet/images/";

    const mapEl = this.shadowRoot.querySelector('#map');
    // A bearing lays the map out in a turned box inside #map (see Bearing.js);
    // without one the map is #map itself, as it always was.
    const bearing = this._config.bearing;
    this._turnedEl = bearing ? createTurnedContainer(mapEl, bearing) : undefined;
    let map;
    try {
      map = L.map(this._turnedEl ?? mapEl, this._config.mapOptions);
    } catch (e) {
      // No map means no teardown, so take the turned box away here, or the
      // next setup would add a second one.
      this._turnedEl?.remove();
      this._turnedEl = undefined;
      throw e;
    }
    if (bearing) {
      turnMap(map, bearing);
    }

    // Add dark class if darkmode
    this._isDarkMode() ? mapEl.classList.add('dark') : mapEl.classList.add('light');

    if (this._config.tileLayer) {
      let tileUrl = this.urlResolver.resolveUrl(this._config.tileLayer.url);
      let layer = new TileLayer(tileUrl, this._config.tileLayer.options);
      map.addLayer(layer);
      this.urlResolver.registerLayer(layer, this._config.tileLayer.url);
    }

    // Share pan/zoom with other cards in the same sync_group.
    if (this._config.syncGroup) {
      map.on('moveend', () => setSharedView(
        this._config.syncGroup,
        map.getCenter(),
        map.getZoom(),
        !this.entitiesRenderService?._isAutoFitting,
      ));
    }

    this._setupDoubleTapZoom(map);
    return map;
  }

  /**
   * Zoom in around the tapped/clicked point on double-click and double-tap.
   *
   * Leaflet's built-in doubleClickZoom already zooms around the point on
   * desktop, but double-tap on touch (notably iOS) is unreliable, so we detect
   * it manually and suppress any duplicate synthesized dblclick.
   */
  _setupDoubleTapZoom(map) {
    if (map.options.doubleClickZoom === false) return;
    map.doubleClickZoom.disable();

    const zoomAround = (containerPoint) => {
      const zoom = map.getZoom() + (map.options.zoomDelta || 1);
      if (map.options.doubleClickZoom === 'center') {
        map.setZoom(zoom);
      } else {
        map.setZoomAround(containerPoint, zoom);
      }
    };

    let suppressClickUntil = 0;
    map.on('dblclick', (e) => {
      if (Date.now() < suppressClickUntil) return; // already handled as a tap
      zoomAround(e.containerPoint);
    });

    let lastTapTime = 0;
    let lastTapPoint = null;
    map.getContainer().addEventListener('touchend', (ev) => {
      if (ev.touches.length !== 0 || ev.changedTouches.length !== 1) return;
      const point = map.mouseEventToContainerPoint(ev.changedTouches[0]);
      const now = Date.now();
      if (now - lastTapTime < 300 && lastTapPoint && point.distanceTo(lastTapPoint) < 40) {
        ev.preventDefault();
        suppressClickUntil = now + 500;
        zoomAround(point);
        lastTapTime = 0;
        lastTapPoint = null;
      } else {
        lastTapTime = now;
        lastTapPoint = point;
      }
    }, { passive: false });
  }



  setConfig(config) {
    const next = new MapConfig(config);
    // A card that fills its entities in (auto-entities) sets a new config each
    // time its list changes. When nothing but the entities changed, and the
    // map is already drawn, change its markers in place: rebuilding the map
    // reloads every tile and overlay. An identical config changes nothing.
    if (this.map && !this.setupNeeded && this.config && this.map._loaded && !next.isEmpty
        && this._sameButEntities(this.config, config)
        && this.entitiesRenderService.setEntities(next.entities)) {
      const changed = JSON.stringify(this.config.entities ?? []) !== JSON.stringify(config.entities ?? []);
      this.config = config;
      this._config = next;
      this.initialViewRenderService.config = next;
      if (changed) {
        // As a rebuild would: the view the config asks for, now with these
        // entities. Through setup(), which waits until the map has a size: a
        // hidden map fitted now would come back at world zoom.
        try {
          this.initialViewRenderService.setup();
        } catch (e) {
          Logger.error(e);
        }
      }
      this.requestUpdate();
      return;
    }
    this.config = config;
    this._config = next;
    this.setupNeeded = true;
  }

  /** Whether two card configs differ in their `entities` at most. */
  _sameButEntities(a, b) {
    const rest = (c) => JSON.stringify({...c, entities: undefined});
    return rest(a) === rest(b);
  }

  // The height of your card. Home Assistant uses this to automatically
  // distribute all cards over the available columns.
  getCardSize() {
    return this._config.cardSize;
  }

  connectedCallback() {
    super.connectedCallback();
    this._watchShown();
    Logger.debug("[MapCard.connectedCallback] called");
    if (this.setupNeeded) {
      this.requestUpdate();
    }
  }

  _teardown() {
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.historyService?.unsubscribe();
    this.dateRangeManager?.disconnect();
    this.linkedEntityService?.disconnect();
    this.pluginsRenderService?.cleanup();
    this.geoJsonRenderService?.cleanup();
    this.entitiesRenderService?.cleanup();
    this.map.remove();
    this.map = undefined;
    if (this._turnedEl) {
      removeTurnedContainer(this._turnedEl);
      this._turnedEl = undefined;
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._shownObserver?.disconnect();
    this._shownObserver = undefined;
    this._shownCard = undefined;
    Logger.debug("[MapCard.disconnectedCallback] called");
    if (this.map) {
      this._teardown();
      this.setupNeeded = true;
    }
  }

  _isDarkMode() {
    return (
      this.themeMode === "dark" ||
      (this.themeMode === "auto" && Boolean(this.hass.themes.darkMode))
    );
  }

  static getStubConfig(hass) {
    // Find a power entity for default
    const sampleEntities = Object.keys(hass.states).filter(
      (entityId) => {
        const entity = hass.states[entityId];
        return (entity.state && entity.attributes && entity.attributes.latitude && entity.attributes.longitude);
      }
    );

    // Sample config
    return {
      type: 'custom:map-card',
      history_start: '24 hours ago',
      entities: sampleEntities
    };
  }

  static get styles() {
    return css`
      ha-card {
        height: 100%;
        display: flex;
        width: 100%;
        flex-direction: column;
        overflow: hidden;
      }
      #mapContainer {
        border-radius: var(--ha-card-border-radius, 12px);
        overflow: hidden;
        z-index: 0;
        height: 100%;
        width: 100%;
      }
      #map {
        height: 100%;
      }
      /* Leaflet's own positioning, copied from leaflet.css 1.9.4 (resync it on an
         upgrade) so it applies before that stylesheet loads. Until it
         does, tiles sit in normal flow and stretch the map; Leaflet then
         sizes the view to the taller map and loads more tiles, which stretch it
         again, so on a slow load a card can grow to thousands of pixels. */
      .leaflet-container {
        overflow: hidden;
      }
      .leaflet-pane,
      .leaflet-layer,
      .leaflet-tile-container,
      .leaflet-tile,
      .leaflet-marker-icon,
      .leaflet-marker-shadow,
      .leaflet-image-layer,
      .leaflet-pane > svg,
      .leaflet-pane > canvas {
        position: absolute;
        left: 0;
        top: 0;
      }
      .leaflet-tile {
        visibility: hidden;
      }
      .leaflet-tile-loaded {
        visibility: inherit;
      }
      .leaflet-pane {
        z-index: 0 !important;
      }
      .leaflet-edit-resize {
        border-radius: 50%;
        cursor: nesw-resize !important;
      }
      .leaflet-control,
      .leaflet-top,
      .leaflet-bottom {
        z-index: 1 !important;
      }
      .leaflet-tooltip {
        padding: 8px;
        font-size: 90%;
        background: rgba(80, 80, 80, 0.9) !important;
        color: white !important;
        border-radius: 4px;
        box-shadow: none !important;
      }
      .distance-tooltip {
        padding: 4px 8px;
        font-size: 12px;
        font-weight: bold;
        background: rgba(0, 0, 0, 0.8) !important;
        color: white !important;
        border-radius: 12px;
        border: none !important;
        white-space: nowrap;
      }
      .distance-tooltip::before {
        display: none;
      }
      #map.dark {
         background: #090909;
        color: #ffffff;
        --map-filter: invert(0.9) hue-rotate(170deg) brightness(1.5)
          contrast(1.2) saturate(0.3);
      }
      #map.dark .leaflet-control-attribution {
        background: #000000cc;
        color: #ffffff;
      }
      #map.dark .leaflet-control-attribution a {
        color: #ffffff;
      }
      #map.light {
        background: #ffffff;
        color: #000000;
        --map-filter: invert(0);
      }
      .dark .leaflet-bar a {
        background-color: #1c1c1c;
        color: #ffffff;
      }
      .dark .leaflet-bar a:hover {
        background-color: #313131;
      }
      .leaflet-tile-pane {
        filter: var(--map-filter);
      }
      /* bearing: #map keeps its place on screen, and the map is laid out in a
         box inside it, transposed for a quarter turn and turned about its centre
         (the transform is set on the element). Container query units size it
         off #map. */
      #map.map-card-turned {
        position: relative;
        overflow: hidden;
        container-type: size;
      }
      .map-card-rotated {
        position: absolute;
        left: 0;
        top: 0;
        width: 100%;
        height: 100%;
      }
      /* The map's own box shows #map's background (theme), as #map did. */
      #map.map-card-turned > .map-card-rotated {
        background: inherit;
      }
      .map-card-rotated.map-card-quarter-turn {
        width: 100cqh;
        height: 100cqw;
        left: calc(50cqw - 50cqh);
        top: calc(50cqh - 50cqw);
      }
      /* Controls are laid back over the card, the right way up. */
      .map-card-rotated > .leaflet-control-container {
        position: absolute;
        width: 100cqw;
        height: 100cqh;
        left: calc(50% - 50cqw);
        top: calc(50% - 50cqh);
        transform: rotate(var(--map-card-upright));
        pointer-events: none;
      }
      /* Markers stand upright about their anchor. Leaflet positions the marker
         element itself, and the spread wrapper carries the spread offset (in
         the map's frame), so what is turned is what's inside those. */
      .map-card-rotated map-card-entity-marker {
        display: block;
      }
      .map-card-rotated .spread-wrapper > *,
      .map-card-rotated .leaflet-marker-icon > :not(.spread-wrapper) {
        transform: rotate(var(--map-card-upright));
        transform-origin: var(--map-card-anchor, center);
      }
      /* Tooltip text: written vertically for a quarter turn, so its box has
         the text's shape, and the half turn that may be left over done on the
         text (see Bearing.js). */
      .map-card-quarter-turn .leaflet-tooltip {
        writing-mode: vertical-rl;
      }
      .map-card-rotated .map-card-upright {
        display: inline-block;
      }
      .map-card-bearing-180 .map-card-upright,
      .map-card-bearing-270 .map-card-upright {
        transform: rotate(180deg);
      }
    `;
  }
}
