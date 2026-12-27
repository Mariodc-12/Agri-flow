"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.UpdateFarmerDto = void 0;
const mapped_types_1 = require("@nestjs/mapped-types");
const create_farmer_dto_1 = require("./create-farmer.dto");
class UpdateFarmerDto extends (0, mapped_types_1.PartialType)(create_farmer_dto_1.CreateFarmerDto) {
}
exports.UpdateFarmerDto = UpdateFarmerDto;
