// Yandex JS API 3.0 scheme customization, with the same layer hierarchy in both themes.
const colors = {
  light: {
    land: '#F6EBD4', water: '#55BFE8', vegetation: '#8FCC8E', park: '#6FB889',
    majorRoad: '#E8A64D', minorRoad: '#FCF7EA', building: '#DDD0B9',
    locality: '#243847', localityHalo: '#FFF8EA',
  },
  dark: {
    land: '#142532', water: '#14587A', vegetation: '#235545', park: '#287256',
    majorRoad: '#C79248', minorRoad: '#435665', building: '#283D4D',
    locality: '#DEEBF0', localityHalo: '#162733',
  },
};

function color(tags, value, elements = 'geometry.fill') {
  return { tags: { any: tags }, elements, stylers: [{ color: value }] };
}

function hide(tags, zoom) {
  return {
    tags: { any: tags },
    stylers: [zoom ? { visibility: 'off', zoom } : { visibility: 'off' }],
  };
}

export function vectorPalette(theme) {
  const palette = colors[theme];
  return [
    color(['land'], palette.land),
    color(['water'], palette.water),
    color(['landcover', 'vegetation'], palette.vegetation),
    color(['park', 'national_park'], palette.park),
    color(['road_1', 'road_2', 'road_3'], palette.majorRoad),
    color(['road_4', 'road_5', 'road_6', 'road_7', 'road_minor'], palette.minorRoad),
    color(['building'], palette.building),
    color(['locality', 'district'], palette.locality, 'label.text.fill'),
    color(['locality', 'district'], palette.localityHalo, 'label.text.outline'),
    hide(['geographic_line']),
    hide(['district', 'road_minor', 'road_7'], [0, 9]),
    hide(['poi', 'transit_location', 'building', 'address'], [0, 12]),
    hide(['shopping', 'fuel_station', 'food_and_drink'], [13, 16]),
  ];
}
