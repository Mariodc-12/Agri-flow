import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class MarketService {
  constructor(private prisma: PrismaService) {}

  // Live average asking price per crop, computed from active listings.
  private async getLiveAverages(location?: string) {
    const where: any = { status: 'AVAILABLE' };
    if (location && location.toUpperCase() !== 'GENERAL') {
      where.location = { equals: location, mode: 'insensitive' };
    }

    const grouped = await this.prisma.product.groupBy({
      by: ['crop', 'unit'],
      where,
      _avg: { price: true },
      _count: { id: true },
    });

    return grouped.map((g: any) => ({
      crop: g.crop,
      unit: g.unit,
      averagePrice: g._avg.price ? Math.round(g._avg.price) : null,
      activeListings: g._count.id,
    }));
  }

  // Combines admin-curated reference prices with live AgriFlow averages.
  async getPricesByLocation(location: string = 'General') {
    const isGeneral = !location || location.toUpperCase() === 'GENERAL';

    let curated = isGeneral
      ? await this.prisma.marketPrice.findMany()
      : await this.prisma.marketPrice.findMany({
          where: { location: { equals: location, mode: 'insensitive' } },
        });

    // Fall back to all curated prices if nothing matches this location
    if (!isGeneral && curated.length === 0) {
      curated = await this.prisma.marketPrice.findMany();
    }

    const live = await this.getLiveAverages(isGeneral ? undefined : location);

    const cropMap = new Map<string, any>();

    curated.forEach((c: (typeof curated)[number]) => {
      cropMap.set(c.crop.toLowerCase(), {
        crop: c.crop,
        location: c.location,
        referencePrice: c.price,
        referenceUnit: c.unit,
        liveAveragePrice: null,
        liveUnit: null,
        activeListings: 0,
      });
    });

    live.forEach((l: any) => {
      const key = l.crop.toLowerCase();
      if (cropMap.has(key)) {
        const entry = cropMap.get(key);
        entry.liveAveragePrice = l.averagePrice;
        entry.liveUnit = l.unit;
        entry.activeListings = l.activeListings;
      } else {
        cropMap.set(key, {
          crop: l.crop,
          location: isGeneral ? 'General' : location,
          referencePrice: null,
          referenceUnit: null,
          liveAveragePrice: l.averagePrice,
          liveUnit: l.unit,
          activeListings: l.activeListings,
        });
      }
    });

    return Array.from(cropMap.values());
  }

  // Admin/ops: create or update a curated reference price for a crop+region.
  // NOTE: not authenticated yet — lock this down once real auth exists.
  async upsertCuratedPrice(data: {
    crop: string;
    location: string;
    price: number;
    unit: string;
  }) {
    return this.prisma.marketPrice.upsert({
      where: {
        crop_location: {
          crop: data.crop,
          location: data.location,
        },
      },
      update: { price: data.price, unit: data.unit },
      create: {
        crop: data.crop,
        location: data.location,
        price: data.price,
        unit: data.unit,
      },
    });
  }
}
