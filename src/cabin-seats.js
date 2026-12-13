      var standardSeatDefs = SEAT_DEFS.slice();
      var cabinSeatRequest = 0;
      var cabinLayoutKey;

      function ensureCabinSeatSettings(key) {
        if (!scope.settings.seats[key] || typeof scope.settings.seats[key] !== 'object') {
          scope.settings.seats[key] = {occupied: false, restraint: 'unbelted'};
        }
        if (!scope.settings.gear[key] || typeof scope.settings.gear[key] !== 'object') {
          scope.settings.gear[key] = {gear: 'none', airbag: false};
        }
      }

      function withCabinSeats(info, apply) {
        var request = ++cabinSeatRequest;
        if (!info || !window.bngApi || !window.bngApi.engineLua) {
          apply(info);
          return;
        }
        var module = 'extensions.beamngInjuryRepair';
        var query = module + ' and ' + module + '.cabinSeats and ' + module + '.cabinSeats(' + Number(info.objID) + ')';
        window.bngApi.engineLua('(' + query + ') or false', function (layout) {
          if (request !== cabinSeatRequest || staleInstance()) return;
          if (layout && Number(layout.id) === Number(info.objID)) info.cabin = layout;
          apply(info);
        });
      }

      function applyCabinSeats(info) {
        var cabin = info && info.cabin;
        var seats = cabin && Array.isArray(cabin.seats) ? cabin.seats : [];
        var layoutKey = cabin ? info.objID + ':' + seats.map(function (seat) { return seat.id; }).join(',') : '';
        if (layoutKey === cabinLayoutKey) return;
        cabinLayoutKey = layoutKey;
        scope.injuryCabinLayout = !!cabin;
        SEAT_DEFS = cabin ? [standardSeatDefs[0]] : standardSeatDefs.slice();
        if (cabin) {
          var rows = [];
          var seatIds = new Set(seats.map(function (seat) { return seat.id; }));
          var maxRow = seats.reduce(function (last, seat) { return Math.max(last, parseInt(seat.id, 10)); }, 1);
          seats.forEach(function (seat) {
            var match = /^(\d+)([LRC])([A-Z]?)$/.exec(seat.id);
            if (!match) return;
            var row = Number(match[1]);
            var side = match[2] === 'L' ? 'left' : match[2] === 'R' ? 'right' : 'center';
            var position = match[3] === 'W' ? ' window' :
              (match[3] === 'A' && seatIds.has(row + match[2] + 'W') ? ' aisle' : (match[3] ? ' ' + match[3] : ''));
            var label = 'Row ' + row + ' ' + side + position;
            var key = 'bus_' + seat.id;
            var longitudinal = maxRow > 1 ? 1 - 2 * (row - 1) / (maxRow - 1) : 0;
            var def = {key: key, label: label, short: seat.id, row: longitudinal >= 0 ? 'front' : 'rear',
              side: side, cabinSeat: true, longitudinal: longitudinal, ns: key, reportNs: 'rpt_' + key};
            var group = rows[rows.length - 1];
            if (!group || group.number !== row) { group = {number: row, seats: []}; rows.push(group); }
            group.seats.push(def);
            SEAT_DEFS.push(def);
            ensureCabinSeatSettings(key);
            syncTierFromGear(key);
            ensureOccupantProfile(key);
          });
          rows.forEach(function (row) {
            var left = 0;
            var right = row.seats.filter(function (seat) { return seat.side === 'right'; }).length;
            row.seats.forEach(function (seat) {
              seat.column = seat.side === 'left' ? ++left : seat.side === 'center' ? 4 : 8 - right--;
            });
          });
          scope.injuryCabinRows = rows;
          info.frontSeats = 1;
          info.rearSeats = SEAT_DEFS.length - 1;
          info.seatsKnown = info.partsKnown = true;
        }
        scope.injuryEffectsSeats = SEAT_DEFS;
        if (!seatDef(scope.injuryOccupantEditor.key)) scope.injuryOccupantEditor.key = 'driver';
      }
