"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ATISService = exports.ControllerService = void 0;
class ControllerService {
    data = [];
    update(data) { this.data = Array.isArray(data) ? data : []; }
    get() { return this.data; }
}
exports.ControllerService = ControllerService;
class ATISService {
    data = {};
    update(data) {
        if (!data)
            return;
        if (Array.isArray(data)) {
            const normalized = {};
            for (const item of data) {
                if (item.airport)
                    normalized[item.airport.toUpperCase()] = item;
            }
            this.data = normalized;
        }
        else if (typeof data === 'object') {
            this.data = data;
        }
    }
    get() { return this.data; }
}
exports.ATISService = ATISService;
