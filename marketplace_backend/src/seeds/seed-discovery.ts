import dataSource from '../config/database/data-source';
import { User } from '../app/user/entities/user.entity';
import { ProviderProfile } from '../app/provider/entities/provider-profile.entity';
import { ProviderServiceArea } from '../app/provider/entities/provider-service-area.entity';
import { ProviderAvailability } from '../app/scheduling/entities/provider-availability.entity';
import { ServiceCategory } from '../app/service/entities/service-category.entity';
import { Service } from '../app/service/entities/service.entity';
import { UserRole } from '../shared/types/user-role.enum';
import { VerificationStatus } from '../shared/types/verification-status.enum';
import { PROVIDERS_DATA, SERVICES_DATA } from './discovery-data';

const CATEGORIES_DATA = [
  {
    name: 'Sửa điện lạnh',
    slug: 'sua-dien-lanh',
    isActive: true,
  },
  {
    name: 'Sửa điện nước',
    slug: 'sua-dien-nuoc',
    isActive: true,
  },
  {
    name: 'Sửa khóa & Cửa cuốn',
    slug: 'sua-khoa-cua-cuon',
    isActive: true,
  },
  {
    name: 'Thông tắc vệ sinh',
    slug: 'thong-tac-ve-sinh',
    isActive: true,
  },
  {
    name: 'Vệ sinh nhà cửa',
    slug: 've-sinh-nha-cua',
    isActive: true,
  },
  {
    name: 'Thiết bị gia dụng',
    slug: 'thiet-bi-gia-dung',
    isActive: true,
  },
  {
    name: 'Sơn sửa & Chống thấm',
    slug: 'son-sua-chong-tham',
    isActive: true,
  },
  {
    name: 'Đồ gỗ & Nội thất',
    slug: 'do-go-noi-that',
    isActive: true,
  },
];

async function seed() {
  console.log('🚀 Khởi động kết nối database...');
  await dataSource.initialize();
  console.log('✅ Đã kết nối PostgreSQL thành công.');

  // Đảm bảo cột is_online tồn tại nếu DB chưa chạy phần ALTER TABLE bổ sung
  await dataSource.query(
    'ALTER TABLE "provider_profile" ADD COLUMN IF NOT EXISTS "is_online" boolean NOT NULL DEFAULT true',
  );

  const categoryRepo = dataSource.getRepository(ServiceCategory);
  const userRepo = dataSource.getRepository(User);
  const profileRepo = dataSource.getRepository(ProviderProfile);
  const areaRepo = dataSource.getRepository(ProviderServiceArea);
  const availabilityRepo = dataSource.getRepository(ProviderAvailability);
  const serviceRepo = dataSource.getRepository(Service);

  // 1. Upsert 8 danh mục chuẩn Servigo
  console.log('📦 Bắt đầu upsert 8 danh mục chuẩn Servigo...');
  const categoryMap = new Map<string, ServiceCategory>();
  for (const catData of CATEGORIES_DATA) {
    let cat = await categoryRepo.findOne({ where: { slug: catData.slug } });
    if (!cat) {
      cat = categoryRepo.create(catData);
    } else {
      cat.name = catData.name;
      cat.isActive = catData.isActive;
    }
    const savedCat = await categoryRepo.save(cat);
    categoryMap.set(savedCat.slug, savedCat);
  }
  console.log(`✅ Đã đồng bộ ${categoryMap.size} danh mục.`);

  // 2. Upsert 6 Nhà cung cấp mẫu
  console.log('👷 Bắt đầu tạo/cập nhật 6 Nhà cung cấp mẫu...');
  const providerProfileMap = new Map<string, ProviderProfile>();

  for (const pData of PROVIDERS_DATA) {
    // 2.1 User
    let user = await userRepo.findOne({ where: { email: pData.email } });
    if (!user) {
      user = userRepo.create({
        email: pData.email,
        name: pData.name,
        phone: pData.phone,
        image: pData.image,
        role: UserRole.PROVIDER,
        emailVerified: true,
      });
    } else {
      user.name = pData.name;
      user.phone = pData.phone;
      user.image = pData.image;
      user.role = UserRole.PROVIDER;
    }
    user = await userRepo.save(user);

    // 2.2 ProviderProfile
    let profile = await profileRepo.findOne({ where: { userId: user.id } });
    if (!profile) {
      profile = profileRepo.create({
        userId: user.id,
        displayName: pData.name,
        bio: pData.bio,
        experienceYears: pData.experienceYears,
        phone: pData.phone,
        isOnline: pData.isOnline,
        verificationStatus: VerificationStatus.APPROVED,
        approvedAt: new Date(),
      });
    } else {
      profile.displayName = pData.name;
      profile.bio = pData.bio;
      profile.experienceYears = pData.experienceYears;
      profile.phone = pData.phone;
      profile.isOnline = pData.isOnline;
      profile.verificationStatus = VerificationStatus.APPROVED;
      profile.approvedAt = profile.approvedAt || new Date();
    }
    profile = await profileRepo.save(profile);
    providerProfileMap.set(pData.email, profile);

    // 2.3 ProviderServiceArea
    let area = await areaRepo.findOne({ where: { providerId: profile.id } });
    if (!area) {
      area = areaRepo.create({
        providerId: profile.id,
        areaName: pData.areaName,
        centerLatitude: pData.centerLatitude,
        centerLongitude: pData.centerLongitude,
        radiusKm: pData.radiusKm,
        isActive: true,
      });
    } else {
      area.areaName = pData.areaName;
      area.centerLatitude = pData.centerLatitude;
      area.centerLongitude = pData.centerLongitude;
      area.radiusKm = pData.radiusKm;
      area.isActive = true;
    }
    await areaRepo.save(area);
  }
  console.log(
    `✅ Đã tạo/cập nhật ${PROVIDERS_DATA.length} Thợ APPROVED kèm vùng phục vụ.`,
  );

  // 3. Upsert 10 Dịch vụ ACTIVE mẫu (phủ kín 8 danh mục)
  console.log('🛠️ Bắt đầu tạo 10 dịch vụ ACTIVE mẫu...');
  for (const sData of SERVICES_DATA) {
    const profile = providerProfileMap.get(sData.providerEmail);
    const category = categoryMap.get(sData.categorySlug);

    if (!profile || !category) continue;

    let service = await serviceRepo.findOne({
      where: {
        providerId: profile.id,
        title: sData.title,
      },
    });

    if (!service) {
      service = serviceRepo.create({
        providerId: profile.id,
        categoryId: category.id,
        title: sData.title,
        description: sData.description,
        basePrice: sData.basePrice,
        priceUnit: sData.priceUnit,
        durationMinutes: sData.durationMinutes,
        status: sData.status,
      });
    } else {
      service.categoryId = category.id;
      service.description = sData.description;
      service.basePrice = sData.basePrice;
      service.priceUnit = sData.priceUnit;
      service.durationMinutes = sData.durationMinutes;
      service.status = sData.status;
    }

    await serviceRepo.save(service);
  }

  console.log(
    `✅ Đã tạo thành công ${SERVICES_DATA.length} dịch vụ ACTIVE mẫu.`,
  );

  // 4. Bổ sung lịch làm việc mẫu (Thứ 2 - Chủ nhật, 08:00 - 18:00) cho thợ chưa có lịch
  let seededSchedules = 0;
  for (const profile of providerProfileMap.values()) {
    const existingCount = await availabilityRepo.count({
      where: { providerId: profile.id },
    });
    if (existingCount > 0) continue;

    const blocks = Array.from({ length: 7 }, (_, dayOfWeek) =>
      availabilityRepo.create({
        providerId: profile.id,
        dayOfWeek,
        startTime: '08:00:00',
        endTime: '18:00:00',
        isActive: true,
      }),
    );
    await availabilityRepo.save(blocks);
    seededSchedules += 1;
  }
  console.log(
    `📅 Đã bổ sung lịch làm việc mẫu cho ${seededSchedules} nhà cung cấp.`,
  );

  console.log('🎉 Seed discovery data hoàn tất 100%!');
  await dataSource.destroy();
}

seed().catch((err) => {
  console.error('❌ Lỗi chạy seed discovery:', err);
  process.exit(1);
});
