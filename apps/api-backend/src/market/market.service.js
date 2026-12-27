"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MarketService = void 0;
const common_1 = require("@nestjs/common");
let MarketService = class MarketService {
    // Now accepts a location to filter prices
    getPricesByLocation(location = 'General') {
        const allPrices = [
            { id: '1', crop: 'Cocoa', price: 1200, unit: 'kg', trend: 'up', change: '+5%', location: 'IBADAN' },
            { id: '2', crop: 'Maize', price: 480, unit: 'kg', trend: 'down', change: '-2%', location: 'IBADAN' },
            { id: '3', crop: 'Maize', price: 410, unit: 'kg', trend: 'up', change: '+3%', location: 'KANO' },
            { id: '4', crop: 'Cassava', price: 8500, unit: '50kg bag', trend: 'stable', change: '0%', location: 'OYO' },
            { id: '5', crop: 'Yam', price: 2800, unit: 'tuber', trend: 'up', change: '+15%', location: 'LAGOS' },
        ];
        // Filter by the user's location, or return all if no match
        const filtered = allPrices.filter(p => p.location.toUpperCase() === location.toUpperCase());
        return filtered.length > 0 ? filtered : allPrices;
    }
};
exports.MarketService = MarketService;
exports.MarketService = MarketService = __decorate([
    (0, common_1.Injectable)()
], MarketService);
