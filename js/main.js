'use strict';
// Dane County Development Opportunity Explorer
// script by Linzheng Yu

// config
const CONFIG = {
  center:[43.08, -89.42],
  countyZoom:9.25,
  zoneZoom:11.25,
  hexZoom:12.6,
  exitZoom:10.25,
  minZoom:8.5,
  maxZoom:15,
  boundsPad:[24, 24]
};
const FILES = {
  hex:'data/dane_hex_web.geojson',
  exploreZones:'data/suitability_zones_web.geojson',
  zones:'data/opportunity_zones_web.geojson',
  county:'data/dane_county_boundary_web.geojson',
  municipalities:'data/municipal_boundaries_web.geojson',
  roads:'data/roads_context_web.geojson',
  majorRoads:'data/major_roads_web.geojson',
  labels:'data/municipal_labels.json',
  stats:'data/site_stats.json'
};
// base map cfg
const TILE_URL = 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png';
const TILE_ATTR = '&copy; OpenStreetMap contributors &copy; CARTO';
const SCENARIOS = {
  residential: {
    label:'Residential Growth',
    shortLabel:'Residential',
    scoreField:'residential_score',
    color:'#169b87',
    soft:'#e7f7f3'
  },
  economic: {
    label:'Economic Development',
    shortLabel:'Economic',
    scoreField:'economic_score',
    color:'#2a6fdb',
    soft:'#e8f0ff'
  },
  redevelopment: {
    label:'Redevelopment',
    shortLabel:'Redevelopment',
    scoreField:'redevelopment_score',
    color:'#df7d2e',
    soft:'#fff1e6'
  }

};

// score field labels
const VARIABLES = {
  residential_score: {
    label: "Residential Suitability",
    scenario: "residential",
  },
  economic_score: {
    label: "Economic Suitability",
    scenario: "economic",
  },
  redevelopment_score: {
    label: "Redevelopment Suitability",
    scenario: "redevelopment",
  },
  flood_score: {
    label: "Flood Safety",
  },
  slope_score: {
    label: "Slope Suitability",
  },
  land_cover_score: {
    label: "Land Cover Suitability",
  },
  road_access_score: {
    label: "Road Access",
  },
  impervious_score: {
    label: "Low Impervious Surface",
  },
  redevelopment_signal: {
    label: "Redevelopment Signal",
  },
};

// metric list
const METRICS = [
  ['flood_score', 'Flood Safety'],
  ['slope_score', 'Slope Suitability'],
  ['land_cover_score', 'Land Cover'],
  ['road_access_score', 'Road Access'],
  ['impervious_score', 'Impervious Suitability'],
  ['redevelopment_signal', 'Redevelopment Signal']
];

// state
const state = {
  view:'overview',
  scenario:'residential',
  variable:'residential_score',
  filters: {
    core:true,
    secondary:true
  },
  selectedZone:null,
  selectedHex:null,
  selectedCandidate:null
};
// JSON data stores
const data = {
  hex:null,
  exploreZones:null,
  zones:null,
  county:null,
  municipalities:null,
  roads:null,
  majorRoads:null,
  labels:null,
  stats:null,
  hexById:new Map(),
  exploreZonesById:new Map(),
  zonesById:new Map(),
  exploreByScenario:new Map(),
  zonesByScenario:new Map(),
  hexByExploreZone:new Map(),
  hexByOpportunityZone:new Map()
};
// Leaflet map refs
const maps = {

};
const layers = {

};

// load data
async function loadJson(path, label) {
  setLoading(`Loading ${label}...`);
  const r=await fetch(path);
  if(!r.ok) throw new Error(`${label} failed: ${r.status}`);
  return r.json();

}
async function loadData() {
  const fast=await Promise.all([
    loadJson(FILES.exploreZones, 'explore zones'),
    loadJson(FILES.zones, 'opportunity zones'),
    loadJson(FILES.county, 'county boundary'),
    loadJson(FILES.municipalities, 'municipal boundaries'),
    loadJson(FILES.roads, 'roads'),
    loadJson(FILES.majorRoads, 'major roads'),
    loadJson(FILES.labels, 'labels'),
    loadJson(FILES.stats, 'site statistics')
  ]);
  [data.exploreZones, data.zones, data.county, data.municipalities, data.roads, data.majorRoads, data.labels, data.stats]=fast;
  indexZones(data.exploreZones,
  data.exploreZonesById,
  data.exploreByScenario);
  indexZones(data.zones,
  data.zonesById,
  data.zonesByScenario);
  data.hex=await loadJson(FILES.hex,
  'hexagons');
  indexHexagons();

}
// zone lookup indexes
function indexZones(fc, byId, byScenario) {
  fc.features.forEach(f=> {
    const p=f.properties; byId.set(p.zone_id,
    f); if(!byScenario.has(p.scenario)) byScenario.set(p.scenario,
    []); byScenario.get(p.scenario).push(f);
  });
  Object.keys(SCENARIOS).forEach(k=>(byScenario.get(k)||[]).sort((a,
  b)=>a.properties.rank-b.properties.rank));

}
// hex lookup indexes
function indexHexagons() {
  data.hex.features.forEach(f=> {
    const p=f.properties; data.hexById.set(String(p.GRID_ID).toUpperCase(),
    f); Object.keys(SCENARIOS).forEach(s=> {
      addHexIndex(data.hexByExploreZone,
      p[`${s}_explore_zone_id`],
      f); addHexIndex(data.hexByOpportunityZone,
      p[`${s}_opportunity_zone_id`],
      f);
    });
  });

}
function addHexIndex(index, zid, feature) {
  if(!zid) return;
  if(!index.has(zid)) index.set(zid,
  []);
  index.get(zid).push(feature);

}
// loading UI text
function setLoading(text) {
  const el=document.getElementById('loadingStatus');
  if(el) el.textContent=text;

}
function showLoadError(err) {
  const el=document.getElementById('loadingStatus');
  if(el) el.textContent=`Loading failed. Start a local server and reload. ${err.message}`;

}

// maps
// shared map setup
function createMap(id, opts= {

}) {
  const map=L.map(id,
  {
    zoomControl:opts.zoomControl!==false,
    preferCanvas:true,
    zoomSnap:.25,
    wheelPxPerZoomLevel:90,
    minZoom:CONFIG.minZoom,
    maxZoom:CONFIG.maxZoom
  }).setView(CONFIG.center,
  CONFIG.countyZoom);
  if(opts.zoomControl!==false) map.zoomControl.setPosition('topright');
  L.control.scale({
    position:'bottomleft',
    metric:true,
    imperial:true
  }).addTo(map);
  addHomeControl(map);
  if(opts.search) addSearchControl(map,
  opts.search);
  return map;

}
// home map control
function addHomeControl(map) {
  const Home=L.Control.extend({
    options: {
      position:'topright'
    },
    onAdd() {
      const c=L.DomUtil.create('div',
      'leaflet-bar'); const a=L.DomUtil.create('a',
      'map-control-button',
      c); a.href='#'; a.title='Home'; a.innerHTML='⌂'; L.DomEvent.on(a,
      'click',
      e=> {
        L.DomEvent.preventDefault(e); map.setView(CONFIG.center,
        CONFIG.countyZoom); clearSelection(); renderActiveView();
      }); return c;
    }

  });
  map.addControl(new Home());

}
// search UI control
function addSearchControl(map, type) {
  const Search=L.Control.extend({
    options: {
      position:'topleft'
    },
    onAdd() {
      const c=L.DomUtil.create('div',
      'map-search-control');
      c.innerHTML='<input type="search" placeholder="GRID/ Zone ID"><button>Go</button>';
      L.DomEvent.disableClickPropagation(c);
      const input=c.querySelector('input');
      const button=c.querySelector('button');
      const run=()=>runSearch(input.value,
      type);
      button.addEventListener('click',
      run);
      input.addEventListener('keydown',
      e=> {
        if(e.key==='Enter') run();
      }); return c;
    }

  });
  map.addControl(new Search());

}
// base map layers
function addBaseLayers(map, key) {
  const group=L.layerGroup().addTo(map);
  L.tileLayer(TILE_URL,
  {
    attribution:TILE_ATTR,
    maxZoom:20,
    opacity:.78
  }).addTo(group);
  L.geoJSON(makeOutsideMask(),
  {
    interactive:false,
    style: {
      color:'transparent',
      weight:0,
      fillColor:'#f4f7fb',
      fillOpacity:.58
    }

  }).addTo(group);
  L.geoJSON(data.roads,
  {
    interactive:false,
    style: {
      color:'#c5ced9',
      weight:.45,
      opacity:.35
    }

  }).addTo(group);
  L.geoJSON(data.majorRoads,
  {
    interactive:false,
    style: {
      color:'#aab6c3',
      weight:1.2,
      opacity:.52
    }

  }).addTo(group);
  L.geoJSON(data.municipalities,
  {
    interactive:false,
    style: {
      color:'#a9b5c4',
      weight:.7,
      opacity:.38,
      fillOpacity:0
    }

  }).addTo(group);
  L.geoJSON(data.county,
  {
    interactive:false,
    style: {
      color:'#445267',
      weight:1.4,
      opacity:.8,
      dashArray:'5 5',
      fillOpacity:0
    }

  }).addTo(group);
  data.labels.forEach(l=>L.marker([l.lat, l.lng],
  {
    interactive:false,
    icon:L.divIcon({
      className:'muni-label',
      html:l.name,
      iconSize:[80, 18]
    })
  }).addTo(group));
  layers[`${key}Base`]=group;

}
// county outside mask
function makeOutsideMask() {
  const ring=[[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
  const county=data.county.features[0].geometry;
  const holes=[];
  if(county.type==='Polygon') holes.push(county.coordinates[0]);
  if(county.type==='MultiPolygon') county.coordinates.forEach(p=>holes.push(p[0]));
  return {
    type:'Feature',
    properties: {

    },
    geometry: {
      type:'Polygon',
      coordinates:[ring, ...holes]
    }

  };

}
// map layer setup
function initMaps() {
  maps.overview=createMap('overviewMap',
  {
    zoomControl:false
  });
  maps.suitability=createMap('suitabilityMap',
  {
    search:'suitability'});
  maps.zones=createMap('zonesMap',
  {
    search:'zones'
  });
  maps.candidates = createMap('candidatesMap');
  Object.entries(maps).forEach(([k, m])=>addBaseLayers(m, k));
  layers.overviewZones=L.layerGroup().addTo(maps.overview);
  layers.suitabilityZones=L.layerGroup().addTo(maps.suitability);
  layers.suitabilityHex=L.layerGroup().addTo(maps.suitability);
  layers.zonesZones=L.layerGroup().addTo(maps.zones);
  layers.zonesHex=L.layerGroup().addTo(maps.zones);
  layers.candidateZones=L.layerGroup().addTo(maps.candidates);
  layers.candidateMarkers=L.layerGroup().addTo(maps.candidates);
  maps.suitability.on('zoomend',
  ()=>exitOnZoom(maps.suitability));
  maps.zones.on('zoomend',
  ()=>exitOnZoom(maps.zones));

}
function exitOnZoom(map) {
  if(state.selectedZone&&map.getZoom()<CONFIG.exitZoom) {
    clearSelection(false);
    renderActiveView();
  }
}

// ui
// DOM event setup
function initUi() {
  document.querySelectorAll('.nav-button').forEach(b=>b.addEventListener('click',
  ()=>switchView(b.dataset.view)));
  document.querySelectorAll('[data-jump]').forEach(b=>b.addEventListener('click',
  ()=>switchView(b.dataset.jump)));
  document.getElementById('resetButton').addEventListener('click',
  ()=> {
    resetState(); renderAll();
  });
  document.getElementById('aboutButton').addEventListener('click',
  ()=>document.getElementById('aboutModal').classList.remove('hidden'));
  initIntroModal();
  document.getElementById('closeAbout').addEventListener('click',
  ()=>document.getElementById('aboutModal').classList.add('hidden'));
  document.getElementById('aboutModal').addEventListener('click',
  e=> {
    if(e.target.id==='aboutModal') e.currentTarget.classList.add('hidden');});
  document.querySelectorAll('.zone-filter').forEach(i=>i.addEventListener('change',
  syncFilters));
  initPhotos();
  initResizeHandler();
  renderButtons();

}

function initResizeHandler() {
  let resizeTimer = null;

  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);

    resizeTimer = setTimeout(() => {
      Object.values(maps).forEach(map => {
        map.invalidateSize();
      });
    }, 160);
  });
}

// scenario button UI
function renderButtons() {
  const scen = document.getElementById('suitabilityScenarioButtons');

  if (scen) {
    scen.innerHTML = Object.entries(SCENARIOS)
      .map(([k, s]) => `
        <button
          class="tab-pill ${state.scenario === k ? 'active' : ''}"
          data-variable="${s.scoreField}"
          data-scenario="${k}"
          style="--blue:${s.color}"
        >
          ${s.label}
        </button>
      `)
      .join('');
  }

  const comp = document.getElementById('componentButtons');

  if (comp) {
    comp.innerHTML = [
      'flood_score',
      'slope_score',
      'land_cover_score',
      'road_access_score',
      'impervious_score',
      'redevelopment_signal'
    ]
      .map(k => `
        <button
          class="option-button ${state.variable === k ? 'active' : ''}"
          data-variable="${k}"
        >
          <span class="option-dot"></span>
          ${VARIABLES[k].label}
        </button>
      `)
      .join('');
  }

  document.querySelectorAll('[data-variable]').forEach(b =>
    b.addEventListener('click', () => {
      state.variable = b.dataset.variable;

      if (b.dataset.scenario) {
        state.scenario = b.dataset.scenario;
      }

      if (VARIABLES[state.variable].scenario) {
        state.scenario = VARIABLES[state.variable].scenario;
      }

      state.selectedHex = null;

      renderButtons();
      renderSuitability();
    })
  );

  const tabs = document.getElementById('zoneScenarioTabs');

  if (tabs) {
    tabs.innerHTML = Object.entries(SCENARIOS)
      .map(([k, s]) => `
        <button
          class="tab-pill ${state.scenario === k ? 'active' : ''}"
          data-zone-scenario="${k}"
          style="--blue:${s.color}"
        >
          ${s.label}
        </button>
      `)
      .join('');
  }

  document.querySelectorAll('[data-zone-scenario]').forEach(b =>
    b.addEventListener('click', () => {
      state.scenario = b.dataset.zoneScenario;
      state.variable = SCENARIOS[state.scenario].scoreField;

      clearSelection(false);
      renderButtons();
      renderZones();
    })
  );
}

// zone filter sync
function syncFilters(event) {
  if(event&&event.target) {
    state.filters[event.target.value]=event.target.checked;
    document.querySelectorAll(`.zone-filter[value="${event.target.value}"]`).forEach(i=>i.checked=event.target.checked);

  }
  renderActiveView();

}
// nav view switch
function switchView(view) {
  state.view=view;
  document.querySelectorAll('.nav-button').forEach(b=>b.classList.toggle('active',
  b.dataset.view===view));
  document.querySelectorAll('.view').forEach(e=>e.classList.remove('active'));
  document.getElementById(`${view}View`).classList.add('active');
  setTimeout(()=> {
    Object.values(maps).forEach(m=>m.invalidateSize()); renderActiveView();
  },
  40);

}
function renderActiveView() {
  if(state.view==='overview') renderOverview();
  if(state.view==='suitability') renderSuitability();
  if(state.view==='zones') renderZones();
  if(state.view==='candidates') renderCandidates();

}
function renderAll() {
  renderButtons();
  renderOverview();
  renderSuitability();
  renderZones();
  renderCandidates();
}

function resetState() {
  state.scenario='residential';
  state.variable='residential_score';
  state.filters= {
    core:true,
    secondary:true
  };
  state.selectedCandidate=null;
  clearSelection(false);
  document.querySelectorAll('.zone-filter').forEach(i=>i.checked=true);
  Object.values(maps).forEach(m=>m.setView(CONFIG.center,
  CONFIG.countyZoom));

}

function initIntroModal() {
  const modal=document.getElementById('introModal');
  const close=document.getElementById('closeIntro');

  if(!modal) return;

  const hideIntro=()=> {
    modal.classList.add('hidden');
  };

  if(close) {
    close.addEventListener('click',
    hideIntro);
  }

  modal.addEventListener('click',
  event=> {
    if(event.target.id==='introModal') hideIntro();
  });
}

// img background setup
function initPhotos() {
  document.querySelectorAll('.photo-slot[data-img]').forEach(e=> {
    e.style.backgroundImage = `url(${e.dataset.img})`;
  });
}

// overview
function renderOverview() {
  renderOverviewStats();
  layers.overviewZones.clearLayers();
  const top=[];
  Object.keys(SCENARIOS).forEach(s=>top.push(...(data.zonesByScenario.get(s)||[]).filter(z=>z.properties.rank<=10)));
  L.geoJSON({
    type:'FeatureCollection',
    features:top
  },
  {
    style:f=> {
      const s=SCENARIOS[f.properties.scenario];return {
        color:s.color,
        weight:.5,
        opacity:.55,
        fillColor:s.color,
        fillOpacity:f.properties.zone_class==='core'?.25:.14
      };
    },
    interactive:false
  }).addTo(layers.overviewZones);
}

// overview stats cards
function renderOverviewStats() {
  const st = data.stats.stats;

  const rows = [
    {
      value: formatNumber(st.hex_count),
      label: '300-meter hexagon cells',
      image: 'img/stats/hex_cells.jpg'
    },
    {
      value: formatNumber(st.explore_zones_total),
      label: 'exploratory suitability clusters',
      image: 'img/stats/exploratory_clusters.jpg'
    },
    {
      value: formatNumber(st.zones_total),
      label: 'focused opportunity zones',
      image: 'img/stats/focused_zones.jpg'
    },
    {
      value: formatNumber(st.study_area_acres),
      label: 'acres represented by grid',
      image: 'img/stats/study_area_acres.jpg'
    }
  ];

  document.getElementById('overviewStats').innerHTML = rows
    .map(row => `
      <div
        class="stat-card stat-card-image"
        style="background-image:
          linear-gradient(rgba(255,255,255,0.72), rgba(255,255,255,0.72)),
          url('${row.image}')"
      >
        <div class="stat-card-content">
          <div class="stat-label">${row.label}</div>
          <div class="stat-value">${row.value}</div>
        </div>
      </div>
    `)
    .join('');
}

// suitability
function renderSuitability() {
  renderButtons();
  renderLegend('suitabilityLegend');
  renderSuitabilityZones();
  renderSuitabilityHex();
  renderSuitabilityDetail();

}
function renderSuitabilityZones() {
  layers.suitabilityZones.clearLayers();
  const features = scenarioExploreZones(state.scenario);
  L.geoJSON({
    type:'FeatureCollection',
    features
  },
  {
    style:zoneStyle,
    onEachFeature:(f,
    l)=> {
      l.on({
        mouseover:e=>e.target.setStyle({
          weight:1.2,
          fillOpacity:.42
        }),
        mouseout:e=>e.target.setStyle(zoneStyle(f)),
        click:()=>selectZone(f,
        maps.suitability,
        'suitability')
      }); l.bindTooltip(zoneTooltip(f),
      {
        sticky:true,
        direction:'top'
      });
    }

  }).addTo(layers.suitabilityZones);

}

// selected hex layer
function renderSuitabilityHex() {
  layers.suitabilityHex.clearLayers();
  if(!state.selectedZone) return;
  const features=data.hexByExploreZone.get(state.selectedZone.properties.zone_id)||[];
  L.geoJSON({
    type:'FeatureCollection',
    features
  },
  {
    style:hexStyle,
    onEachFeature:(f,
    l)=> {
      l.on({
        mouseover:e=>e.target.setStyle({
          weight:1.2,
          color:'#1a2638',
          fillOpacity:.82
        }),
        mouseout:e=>e.target.setStyle(hexStyle(f)),
        click:e=>selectHex(f,
        e.target,
        maps.suitability)
      }); l.bindTooltip(hexTooltip(f),
      {
        sticky:true
      });
    }

  }).addTo(layers.suitabilityHex);

}
function renderSuitabilityDetail() {
  const box=document.getElementById('suitabilityDetail');
  if(state.selectedHex) {
    box.innerHTML=hexDetailHtml(state.selectedHex);
    drawMetricBars(box,
    state.selectedHex.properties,
    SCENARIOS[state.scenario].color);
    return;

  }
  if(state.selectedZone) {
    box.innerHTML=zoneDetailHtml(state.selectedZone,
    true);
    drawMetricBars(box,
    state.selectedZone.properties,
    SCENARIOS[state.scenario].color);
    return;

  }
  box.innerHTML='<div class="empty-state"><div><strong>Select a cluster</strong><span>Click an exploratory suitability cluster to start.</span></div></div>';

}

// zones
function renderZones() {
  renderButtons();
  renderZoneSummaryMini();
  layers.zonesZones.clearLayers();
  layers.zonesHex.clearLayers();
  const features=scenarioOpportunityZones(state.scenario).filter(showZone);
  L.geoJSON({
    type:'FeatureCollection',
    features
  },
  {
    style:zoneStyle,
    onEachFeature:(f,
    l)=> {
      l.on({
        mouseover:e=>e.target.setStyle({
          weight:1.5,
          fillOpacity:.48
        }),
        mouseout:e=>e.target.setStyle(zoneStyle(f)),
        click:()=>selectZone(f,
        maps.zones,
        'zones')
      }); l.bindTooltip(zoneTooltip(f),
      {
        sticky:true,
        direction:'top'
      });
    }

  }).addTo(layers.zonesZones);
  if(state.selectedZone) renderZoneHexOverlay();
  renderZoneDetail();

}
// zone hex overlay
function renderZoneHexOverlay() {
  layers.zonesHex.clearLayers();
  const features=data.hexByOpportunityZone.get(state.selectedZone.properties.zone_id)||[];
  L.geoJSON({
    type:'FeatureCollection',
    features
  },
  {
    style:f=>({
      color:'#fff',
      weight:.45,
      opacity:.8,
      fillColor:valueColor(f.properties[SCENARIOS[state.scenario].scoreField]),
      fillOpacity:.44
    }),
    onEachFeature:(f,
    l)=> {
      l.on('click',
      e=>selectHex(f,
      e.target,
      maps.zones)); l.bindTooltip(hexTooltip(f),
      {
        sticky:true
      });
    }

  }).addTo(layers.zonesHex);

}
function renderZoneDetail() {
  const box=document.getElementById('zoneDetail');
  if(!state.selectedZone) {
    box.innerHTML=`
    <div class="empty-state">
      <div>
        <strong>Select an opportunity zone</strong>
        <span>Click a focused core or secondary zone to see its planning strategy.</span>
      </div>
    </div>
  `;
    return;

  }
  box.innerHTML=zoneStrategyHtml(state.selectedZone);
  drawMetricBars(box,
  state.selectedZone.properties,
  SCENARIOS[state.scenario].color);

}
// zone stats summary
function renderZoneSummaryMini() {
  const st=data.stats.stats.zones_by_scenario[state.scenario];
  const s=SCENARIOS[state.scenario];
  document.getElementById('zoneSummaryMini').innerHTML=`
    <div class="mini-stat">
      <strong style="color:${s.color}">${st.total}</strong>
      <span>Total focused zones</span>
    </div>
    <div class="mini-stat">
      <strong>${st.core}</strong>
      <span>Core zones</span>
    </div>
    <div class="mini-stat">
      <strong>${st.secondary}</strong>
      <span>Secondary zones</span>
    </div>
  `;

}

// candidates

// candidate tab UI
function renderCandidateTabs() {
  const tabs = document.getElementById('candidateScenarioTabs');

  if (!tabs) return;

  tabs.innerHTML = Object.entries(SCENARIOS)
    .map(([key, scenario]) => `
      <button
        class="tab-pill ${state.scenario === key ? 'active' : ''}"
        data-candidate-scenario="${key}"
        style="--blue:${scenario.color}"
      >
        ${scenario.label}
      </button>
    `)
    .join('');

  document.querySelectorAll('[data-candidate-scenario]').forEach(button =>
    button.addEventListener('click', () => {
      state.scenario = button.dataset.candidateScenario;

      const first = data.stats.top_candidates[state.scenario][0];

      if (first) {
        state.selectedCandidate = data.zonesById.get(first.zone_id);
      }

      renderCandidates();
    })
  );
}

function renderCandidates() {
  renderCandidateTabs();
  renderCandidateLists();
  renderCandidateMap();
  renderCandidateDetail();
}

// candidate list UI
function renderCandidateLists() {
  const box = document.getElementById('candidateLists');
  const scenarioKey = state.scenario;
  const scenario = SCENARIOS[scenarioKey];
  const candidates = data.stats.top_candidates[scenarioKey] || [];

  box.innerHTML = `
    <div class="candidate-section">
      <h3 style="color:${scenario.color}">${scenario.label}</h3>
      ${candidates.slice(0, 5).map(item => {
        const active =
          state.selectedCandidate &&
          state.selectedCandidate.properties.zone_id === item.zone_id
            ? 'active'
            : '';

        const img = candidateImage(scenarioKey, item.rank);

        return `
          <button class="candidate-card ${active}" data-candidate="${item.zone_id}">
            <span class="rank-badge" style="background:${scenario.color}">
              ${item.rank}
            </span>

            <span
              class="candidate-thumb"
             style="background-image:url(${img})"
            ></span>

            <span>
              <span class="candidate-name">${escapeHtml(item.zone_name)}</span>
              <span class="candidate-meta">
                ${capitalize(item.zone_class)} · ${item.size_class} · ${item.hex_count} hexes
              </span>
            </span>

            <span class="candidate-score">${item.avg_score}</span>
          </button>
        `;
      }).join('')}
    </div>
  `;

  document.querySelectorAll('[data-candidate]').forEach(button =>
    button.addEventListener('click', () => selectCandidate(button.dataset.candidate))
  );
}

// candidate map layers
function renderCandidateMap() {
  layers.candidateZones.clearLayers();
  layers.candidateMarkers.clearLayers();
  const ids=[];
  Object.keys(SCENARIOS).forEach(k=>(data.stats.top_candidates[k]||[]).slice(0,
  5).forEach(i=>ids.push(i.zone_id)));
  const features=ids.map(id=>data.zonesById.get(id)).filter(Boolean);
  L.geoJSON({
    type:'FeatureCollection',
    features
  },
  {
    style:f=>({
      color:SCENARIOS[f.properties.scenario].color,
      weight:state.selectedCandidate&&state.selectedCandidate.properties.zone_id===f.properties.zone_id?2:.8,
      opacity:.9,
      fillColor:SCENARIOS[f.properties.scenario].color,
      fillOpacity:state.selectedCandidate&&state.selectedCandidate.properties.zone_id===f.properties.zone_id?.42:.24
    }),
    onEachFeature:(f,
    l)=> {
      l.on('click',
      ()=>selectCandidate(f.properties.zone_id)); l.bindTooltip(zoneTooltip(f),
      {
        sticky:true
      });
    }

  }).addTo(layers.candidateZones);
  features.forEach(f=> {
    const c=L.geoJSON(f).getBounds().getCenter(); const p=f.properties; L.marker(c,
    {
      icon:L.divIcon({
        className:'',
        html:`<div class="zone-label" style="background:${SCENARIOS[p.scenario].color}">${p.rank}</div>`,
        iconSize:[28, 28]
      })
    }).on('click',
    ()=>selectCandidate(p.zone_id)).addTo(layers.candidateMarkers);
  });

}
// candidate detail panel
function renderCandidateDetail() {
  const box=document.getElementById('candidateDetail');
  const first=data.stats.top_candidates.residential[0];
  const c=state.selectedCandidate||data.zonesById.get(first.zone_id);
  state.selectedCandidate=c;
  box.innerHTML=candidateDetailHtml(c);
  drawMetricBars(box,
  c.properties,
  SCENARIOS[c.properties.scenario].color);
  drawComparisonChart(c.properties.scenario);

}
function selectCandidate(zoneId) {
  const z=data.zonesById.get(zoneId);
  if(!z) return;

  state.selectedCandidate=z;
  state.scenario=z.properties.scenario;

  const bounds=L.geoJSON(z).getBounds();
  const currentZoom=maps.candidates.getZoom();

  if(currentZoom<CONFIG.zoneZoom) {
    maps.candidates.fitBounds(bounds,
    {
      padding:CONFIG.boundsPad,
      maxZoom:CONFIG.zoneZoom
    });
  } else {
    maps.candidates.panTo(bounds.getCenter());
  }

  renderCandidates();
}

// search
// search route
function runSearch(raw, type) {
  const value = String(raw || '').trim().toUpperCase();
  if (!value) return;
  if (type === 'suitability') searchExplore(value);
  if (type === 'zones') searchOpportunity(value, maps.zones);
}

// explore search
function searchExplore(value) {
  if(data.exploreZonesById.has(value)) {
    const z=data.exploreZonesById.get(value);
    state.scenario=z.properties.scenario;
    state.variable=SCENARIOS[state.scenario].scoreField;
    selectZone(z,
    maps.suitability,
    'suitability');
    return;

  }
  const h=data.hexById.get(value);
  if(h) {
    const zid=h.properties[`${state.scenario}_explore_zone_id`];
    if(zid&&data.exploreZonesById.has(zid)) {
      selectZone(data.exploreZonesById.get(zid),
      maps.suitability,
      'suitability',
      true);
      selectHex(h,
      null,
      maps.suitability);

    }

  }

}
// opportunity search
function searchOpportunity(value, map, isCandidate=false) {
  if(data.zonesById.has(value)) {
    const z=data.zonesById.get(value);
    if(isCandidate) selectCandidate(value);
    else selectZone(z,
    map,
    'zones');
    return;

  }
  const h=data.hexById.get(value);
  if(h) {
    const zid=h.properties[`${state.scenario}_opportunity_zone_id`];
    if(zid&&data.zonesById.has(zid)) {
      const z=data.zonesById.get(zid);
      if(isCandidate) selectCandidate(zid);
      else {
        selectZone(z,
        map,
        'zones',
        true);
        selectHex(h,
        null,
        map);

      }

    }

  }

}

// selection
// zone selection
function selectZone(feature, map, source, skipZoom=false) {
  state.selectedZone=feature;
  state.selectedHex=null;
  state.scenario=feature.properties.scenario;
  state.variable=VARIABLES[state.variable].scenario?SCENARIOS[state.scenario].scoreField:state.variable;

  if(!skipZoom) {
    const bounds=L.geoJSON(feature).getBounds();
    const currentZoom=map.getZoom();

    if(currentZoom<CONFIG.zoneZoom) {
      map.fitBounds(bounds,
      {
        padding:CONFIG.boundsPad,
        maxZoom:CONFIG.zoneZoom
      });

      setTimeout(()=>map.setZoom(Math.max(map.getZoom(),
      CONFIG.zoneZoom)),
      120);
    } else {
      map.panTo(bounds.getCenter());
    }
  }

  if(source==='suitability') renderSuitability();
  if(source==='zones') renderZones();
}

// hex selection
function selectHex(feature, layer, map) {
  state.selectedHex=feature;
  if(layer) layer.setStyle({
    color:'#121a29',
    weight:1.8,
    fillOpacity:.9
  });
  map.setView(L.geoJSON(feature).getBounds().getCenter(),
  Math.max(map.getZoom(),
  CONFIG.hexZoom));
  if(state.view==='suitability') renderSuitabilityDetail();
  if(state.view==='zones') renderZoneDetail();

}
// clear active selection
function clearSelection(moveMap=true) {
  state.selectedZone=null;
  state.selectedHex=null;
  if(moveMap) {
    maps.suitability.setView(CONFIG.center,
    CONFIG.countyZoom);
    maps.zones.setView(CONFIG.center,
    CONFIG.countyZoom);

  }
  if(layers.suitabilityHex) layers.suitabilityHex.clearLayers();
  if(layers.zonesHex) layers.zonesHex.clearLayers();

}

// styles
function zoneStyle(feature) {
  const p = feature.properties;
  const s = SCENARIOS[p.scenario];
  const selected =
    state.selectedZone &&
    state.selectedZone.properties.zone_id === p.zone_id;

  const coreColor = d3.color(s.color).darker(0.85).formatHex();
  const secondaryColor = d3.color(s.color).brighter(1.25).formatHex();

  const strokeColor = p.zone_class === 'core' ? coreColor : s.color;
  const fillColor = p.zone_class === 'core' ? coreColor : secondaryColor;

  return {
    color: selected ? '#182238' : strokeColor,
    weight: selected ? 2 : p.zone_class === 'core' ? 1.05 : 0.45,
    opacity: selected ? 0.98 : p.zone_class === 'core' ? 0.9 : 0.58,
    fillColor: fillColor,
    fillOpacity: selected
      ? 0.52
      : p.zone_class === 'core'
        ? 0.48
        : 0.16
  };
}


function hexStyle(feature) {
  const v=feature.properties[state.variable];
  return {
    color:'#fff',
    weight:.55,
    opacity:.9,
    fillColor:valueColor(v),
    fillOpacity:.76
  };

}
// score color ramp
function valueColor(value) {
  const v=clamp(Number(value)||0,
  0,
  100)/100;
  return d3.interpolateRgbBasis(['#d75d4a', '#f0bd67', '#dde5a0', '#7ccbb9', '#2b76bd'])(v);

}
function showZone(feature) {
  return Boolean(state.filters[feature.properties.zone_class]);

}
function scenarioExploreZones(s) {
  return data.exploreByScenario.get(s)||[];

}
function scenarioOpportunityZones(s) {
  return data.zonesByScenario.get(s)||[];

}

// details
// cluster detail HTML
function zoneDetailHtml(f, compact=false) {
  const p=f.properties,
  s=SCENARIOS[p.scenario];
  return `
    <span class="detail-kicker" style="color:${s.color};background:${s.soft}">
      ${s.label} · ${capitalize(p.zone_class)}
    </span>
    <h2>${escapeHtml(p.zone_name)}</h2>
    <div class="score-row">
      <div class="score-box">
        <span class="num">${p.avg_score}</span>
        <span class="lab">Average score</span>
      </div>
      <div class="score-box">
        <span class="num">${p.area_acres}</span>
        <span class="lab">Acres</span>
      </div>
      <div class="score-box">
        <span class="num">${p.hex_count}</span>
        <span class="lab">Hexagons</span>
      </div>
    </div>
    <div class="strategy-card">
      <h3>Cluster profile</h3>
      <p><strong>Primary strength:</strong> ${escapeHtml(p.primary_strength)}</p>
      <p><strong>Primary constraint:</strong> ${escapeHtml(p.primary_constraint)}</p>
      ${compact?'<p class="muted">Individual hexagons are now selectable inside this cluster.</p>':''}
    </div>
    <div class="chart-card">
      <h3>Average metrics</h3>
      <div class="metric-list" data-metric-bars></div>
    </div>`;

}
// strategy detail HTML
function zoneStrategyHtml(f) {
  const p=f.properties,
  s=SCENARIOS[p.scenario];
  return `
    <span class="detail-kicker" style="color:${s.color};background:${s.soft}">
      ${s.label} · ${capitalize(p.zone_class)} · ${p.size_class}
    </span>
    <h2>${escapeHtml(p.zone_name)}</h2>
    <div class="score-row">
      <div class="score-box">
        <span class="num">${p.avg_score}</span>
        <span class="lab">Average score</span>
      </div>
      <div class="score-box">
        <span class="num">${p.area_acres}</span>
        <span class="lab">Acres</span>
      </div>
      <div class="score-box">
        <span class="num">${p.rank}</span>
        <span class="lab">Scenario rank</span>
      </div>
    </div>
    <div class="strategy-card">
      <h3>${escapeHtml(p.strategy_type)}</h3>
      <div class="strategy-visual">
        <div class="visual-gridline"></div>
      </div>
      <p>${escapeHtml(p.strategy_text)}</p>
      <p><strong>Strength:</strong> ${escapeHtml(p.primary_strength)}</p>
      <p><strong>Constraint:</strong> ${escapeHtml(p.primary_constraint)}</p>
    </div>
    <div class="chart-card">
      <h3>Scenario and component metrics</h3>
      <div class="metric-list" data-metric-bars></div>
    </div>`;

}
// hex detail HTML
function hexDetailHtml(f) {
  const p=f.properties,
  zid=p[`${state.scenario}_explore_zone_id`]||p[`${state.scenario}_opportunity_zone_id`]||'No zone';
  return `
    <span class="detail-kicker">Selected hexagon</span>
    <h2>${escapeHtml(p.GRID_ID)}</h2>
    <p class="muted">Zone: ${escapeHtml(zid)} · Area: ${p.area_sqkm} sq km</p>
    <div class="score-row">
      <div class="score-box">
        <span class="num">${p.residential_score}</span>
        <span class="lab">Residential</span>
      </div>
      <div class="score-box">
        <span class="num">${p.economic_score}</span>
        <span class="lab">Economic</span>
      </div>
      <div class="score-box">
        <span class="num">${p.redevelopment_score}</span>
        <span class="lab">Redevelopment</span>
      </div>
    </div>
    <div class="strategy-card">
      <h3>Interpretation</h3>
      <p>${hexNarrative(p)}</p>
      <p class="muted">
        Floodplain: ${p.floodplain_pct}% · Slope mean: ${p.slope_mean} · Impervious mean: ${p.impervious_mean}%
      </p>
    </div>
    <div class="chart-card">
      <h3>Component scores</h3>
      <div class="metric-list" data-metric-bars></div>
    </div>`;

}
// candidate detail HTML
function candidateDetailHtml(f) {
  const p=f.properties,
  s=SCENARIOS[p.scenario],
  img=candidateImage(p.scenario,
  p.rank);
  return `
    <div class="candidate-hero" style="background-image:url(${img})"></div>
    <span class="detail-kicker" style="color:${s.color};background:${s.soft}">Top ${s.shortLabel} area</span>
    <h2>${escapeHtml(p.zone_name)}</h2>
    <div class="score-row">
      <div class="score-box">
        <span class="num">${p.avg_score}</span>
        <span class="lab">Overall score</span>
      </div>
      <div class="score-box">
        <span class="num">${p.area_acres}</span>
        <span class="lab">Acres</span>
      </div>
      <div class="score-box">
        <span class="num">${p.hex_count}</span>
        <span class="lab">Hexes</span>
      </div>
    </div>
    <div class="strategy-card">
      <h3>${escapeHtml(p.strategy_type)}</h3>
      <p>${escapeHtml(p.strategy_text)}</p>
      <p><strong>Primary strength:</strong> ${escapeHtml(p.primary_strength)}</p>
      <p><strong>Primary constraint:</strong> ${escapeHtml(p.primary_constraint)}</p>
    </div>
    <div class="chart-card">
      <h3>Score breakdown</h3>
      <div class="metric-list" data-metric-bars></div>
    </div>
    <div class="chart-card">
      <h3>Compare top 3</h3>
      <svg id="comparisonChart" viewBox="0 0 360 210" preserveAspectRatio="none"></svg>
    </div>`;

}
// metric bar UI
function drawMetricBars(container, props, color) {
  const t=container.querySelector('[data-metric-bars]');
  if(!t) return;
  const rows=[
    ['residential_score', 'Residential'],
    ['economic_score', 'Economic'],
    ['redevelopment_score', 'Redevelopment'],
    ...METRICS
  ];
  t.innerHTML=rows.map(([field, label])=> {
    if(props[field]===undefined||props[field]===null||Number.isNaN(Number(props[field]))) return '';
    const v=clamp(Number(props[field]),
    0,
    100);
    return `
      <div class="metric-row">
        <span>${label}</span>
        <span class="metric-bar">
          <span style="width:${v}%;background:${color}"></span>
        </span>
        <span>${Math.round(v)}</span>
      </div>`;
  }).join('');

}
// comparison chart
function drawComparisonChart(scenario) {
  const svg=d3.select('#comparisonChart');
  if(svg.empty()) return;
  svg.selectAll('*').remove();
  const rows=(data.stats.top_candidates[scenario]||[]).slice(0,
  3);
  const fields=['residential_score', 'economic_score', 'redevelopment_score'];
  const labels=['Res.', 'Econ.', 'Red.'];
  const colors=['#169b87', '#2a6fdb', '#df7d2e'];
  const w=360,
  h=210,
  m= {
    top:18,
    right:16,
    bottom:34,
    left:32
  };
  const x0=d3.scaleBand().domain(rows.map(d=>d.zone_id)).range([m.left, w-m.right]).padding(.2);
  const x1=d3.scaleBand().domain(fields).range([0, x0.bandwidth()]).padding(.12);
  const y=d3.scaleLinear().domain([0, 100]).range([h-m.bottom, m.top]);
  svg.append('g').attr('transform',
  `translate(${m.left},0)`).call(d3.axisLeft(y).ticks(4).tickSize(-(w-m.left-m.right))).call(g=>g.selectAll('line').attr('stroke',
  '#e3e9f1')).call(g=>g.select('.domain').remove()).call(g=>g.selectAll('text').attr('fill',
  '#66748a').attr('font-weight',
  700));
  rows.forEach(row=>fields.forEach((field,
  i)=>svg.append('rect').attr('x',
  x0(row.zone_id)+x1(field)).attr('y',
  y(row[field])).attr('width',
  x1.bandwidth()).attr('height',
  y(0)-y(row[field])).attr('rx',
  3).attr('fill',
  colors[i])));
  svg.append('g').attr('transform',
  `translate(0,${h-m.bottom})`).call(d3.axisBottom(x0)).call(g=>g.select('.domain').remove()).call(g=>g.selectAll('text').attr('fill',
  '#66748a').attr('font-weight',
  800));
  labels.forEach((l,
  i)=>svg.append('text').attr('x',
  m.left+i*74).attr('y',
  h-7).attr('fill',
  colors[i]).attr('font-size',
  10).attr('font-weight',
  900).text(l));

}
// color legend
function renderLegend(id) {
  document.getElementById(id).innerHTML=d3.range(9).map(i=>`<span style="background:${valueColor(i/8*100)}"></span>`).join('');

}

// text
// zone tooltip text
function zoneTooltip(f) {
  const p=f.properties;
  return `<strong>${escapeHtml(p.zone_name)}</strong><br>${capitalize(p.zone_class)} · score ${p.avg_score}<br>${p.hex_count} hexagons`;

}

function hexTooltip(f) {
  const p=f.properties;
  return `<strong>${escapeHtml(p.GRID_ID)}</strong><br>${VARIABLES[state.variable].label}: ${p[state.variable]}`;

}
// hex summary text
function hexNarrative(p) {
  const strengths=[],
  constraints=[];
  if(p.flood_score>=85) strengths.push('low mapped floodplain exposure');
  if(p.road_access_score>=80) strengths.push('strong road access');
  if(p.slope_score>=75) strengths.push('favorable terrain');
  if(p.land_cover_score>=75) strengths.push('favorable land cover');
  if(p.flood_score<70) constraints.push('floodplain exposure');
  if(p.slope_score<65) constraints.push('slope limitations');
  if(p.land_cover_score<65) constraints.push('land cover constraints');
  if(p.road_access_score<65) constraints.push('road access limitations');
  return `This hexagon shows ${
    strengths.length?strengths.join(', '):'a balanced score profile'
  }. The main limitation is ${
    constraints.length?constraints.join(', '):'no single dominant mapped constraint'
  }.`;
}

// img file path
function candidateImage(scenario, rank) {
  const safeRank = Math.min(Math.max(Number(rank) || 1, 1), 5);

  return `img/candidates/${scenario}_rank${safeRank}.jpg`;
}

// utils
function formatNumber(v) {
  return new Intl.NumberFormat('en-US',
  {
    maximumFractionDigits:0
  }).format(v);

}
function capitalize(v) {
  return String(v||'').charAt(0).toUpperCase()+String(v||'').slice(1);

}
function clamp(v, min, max) {
  return Math.min(Math.max(v,
  min),
  max);

}
// text safety
function escapeHtml(v) {
  return String(v??'').replace(/&/g,
  '&amp;').replace(/</g,
  '&lt;').replace(/>/g,
  '&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }

// start
async function start(){
  try{
    await loadData();
    initMaps();
    initUi();
    renderAll();
    document.getElementById('loading').classList.add('hidden');
  } catch(err){
    console.error(err);
    showLoadError(err);
  }
}
window.addEventListener('load',start);
