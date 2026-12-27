"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const testing_1 = require("@nestjs/testing");
const farmer_controller_1 = require("./farmer.controller");
const farmer_service_1 = require("./farmer.service");
describe('FarmerController', () => {
    let controller;
    beforeEach(async () => {
        const module = await testing_1.Test.createTestingModule({
            controllers: [farmer_controller_1.FarmerController],
            providers: [farmer_service_1.FarmerService],
        }).compile();
        controller = module.get(farmer_controller_1.FarmerController);
    });
    it('should be defined', () => {
        expect(controller).toBeDefined();
    });
});
