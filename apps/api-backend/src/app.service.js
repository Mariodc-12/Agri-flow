"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("./prisma/prisma.service");
let AppService = class AppService {
    constructor(prisma) {
        this.prisma = prisma;
    }
    getPrices() {
        return [
            { id: '1', name: 'Maize', price: 450, change: '+5%' },
            { id: '2', name: 'Cocoa', price: 1200, change: '-2%' },
        ];
    }
    async registerFarmer(data) {
        return this.prisma.farmer.upsert({
            where: { phone: data.phone },
            update: { name: data.name, location: data.location },
            create: { name: data.name, location: data.location, phone: data.phone },
        });
    }
    // 1. Fetch ALL products for the Marketplace
    async getAllProducts() {
        return this.prisma.product.findMany({
            include: {
                farmer: true,
            },
            orderBy: {
                createdAt: 'desc',
            },
        });
    }
    // 2. Create a new listing in the database
    async createProduct(data) {
        return this.prisma.product.create({
            data: {
                crop: data.crop,
                quantity: data.quantity,
                unit: data.unit,
                price: data.price,
                location: data.location,
                farmerId: data.farmerId,
            },
        });
    }
    // 3. Get listings for a specific farmer's Profile
    async getFarmerProducts(farmerId) {
        return this.prisma.product.findMany({
            where: {
                farmerId: farmerId,
            },
            orderBy: {
                createdAt: 'desc',
            },
        });
    }
};
exports.AppService = AppService;
exports.AppService = AppService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], AppService);
