"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const testing_1 = require("@nestjs/testing");
const farmer_service_1 = require("./farmer.service");
describe('FarmerService', () => {
    let service;
    beforeEach(async () => {
        const module = await testing_1.Test.createTestingModule({
            providers: [farmer_service_1.FarmerService],
        }).compile();
        service = module.get(farmer_service_1.FarmerService);
    });
    it('should be defined', () => {
        expect(service).toBeDefined();
    });
});
