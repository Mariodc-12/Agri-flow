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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.FarmerController = void 0;
const common_1 = require("@nestjs/common");
const farmer_service_1 = require("./farmer.service");
let FarmerController = class FarmerController {
    constructor(farmerService) {
        this.farmerService = farmerService;
    }
    async register(body) {
        return this.farmerService.create(body);
    }
    async login(phone) {
        const farmer = await this.farmerService.findByPhone(phone);
        if (!farmer) {
            throw new common_1.NotFoundException('User not found');
        }
        return farmer;
    }
    async getProfile(id) {
        return this.farmerService.findOne(id);
    }
};
exports.FarmerController = FarmerController;
__decorate([
    (0, common_1.Post)('register'),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], FarmerController.prototype, "register", null);
__decorate([
    (0, common_1.Post)('login'),
    __param(0, (0, common_1.Body)('phone')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], FarmerController.prototype, "login", null);
__decorate([
    (0, common_1.Get)(':id'),
    __param(0, (0, common_1.Param)('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], FarmerController.prototype, "getProfile", null);
exports.FarmerController = FarmerController = __decorate([
    (0, common_1.Controller)('farmer'),
    __metadata("design:paramtypes", [farmer_service_1.FarmerService])
], FarmerController);
