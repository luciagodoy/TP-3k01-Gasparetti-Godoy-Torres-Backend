import User from './user.entity';
import Guest from './guest.entity';
import Province from './province.entity';
import City from './city.entity';
import RoomCategory from './room-category.entity';
import Room from './room.entity';
import Reservation from './reservation.entity';
import Amenity from './amenity.entity';
import AmenityQuota from './amenity-quota.entity';
import AmenityPrice from './amenity-price.entity';
import ReservationAmenity from './reservation-amenity.entity';
import PricingRule from './pricing-rule.entity';

// Todas las asociaciones viven acá para que cada punto de entrada (app, tests, scripts
// de seed) obtenga el mismo grafo de modelos con sólo importar el índice de entidades.

// RESTRICT explícito: si la columna no admite nulos, Sequelize usa CASCADE por defecto y
// borrar una provincia se llevaba sus ciudades y los huéspedes de esas ciudades. Con RESTRICT
// la base rechaza el borrado y BaseService.remove lo informa como 409. Cambiarlo acá no
// modifica una base ya creada: ver docs/database/borrados-restrict.sql.
const restrict = {onDelete: 'RESTRICT'};

RoomCategory.hasMany(Room, {...restrict, foreignKey: 'categoryId', as: 'rooms'});
Room.belongsTo(RoomCategory, {...restrict, foreignKey: 'categoryId', as: 'category'});

Province.hasMany(City, {...restrict, foreignKey: 'provinceId', as: 'cities'});
City.belongsTo(Province, {...restrict, foreignKey: 'provinceId', as: 'province'});

// CASCADE a propósito: el perfil de huésped es parte de la cuenta. Los servicios verifican antes
// que no tenga reservas activas.
User.hasOne(Guest, {foreignKey: 'userId', as: 'guestProfile', onDelete: 'CASCADE'});
Guest.belongsTo(User, {foreignKey: 'userId', as: 'user'});

City.hasMany(Guest, {...restrict, foreignKey: 'cityId', as: 'guests'});
Guest.belongsTo(City, {...restrict, foreignKey: 'cityId', as: 'city'});

const guestForeignKey = {name: 'guestId', field: 'huespedId'};
Guest.hasMany(Reservation, {foreignKey: guestForeignKey, as: 'reservations'});
Reservation.belongsTo(Guest, {foreignKey: guestForeignKey, as: 'guest'});

const roomForeignKey = {name: 'roomId', field: 'habitacionId'};
Room.hasMany(Reservation, {foreignKey: roomForeignKey, as: 'reservations'});
Reservation.belongsTo(Room, {foreignKey: roomForeignKey, as: 'room'});

Amenity.hasMany(AmenityQuota, {...restrict, foreignKey: 'amenityId', as: 'quotas'});
AmenityQuota.belongsTo(Amenity, {...restrict, foreignKey: 'amenityId', as: 'amenity'});

Amenity.hasMany(AmenityPrice, {...restrict, foreignKey: 'amenityId', as: 'prices'});
AmenityPrice.belongsTo(Amenity, {...restrict, foreignKey: 'amenityId', as: 'amenity'});

Reservation.hasMany(ReservationAmenity, {foreignKey: 'reservationId', as: 'consumedAmenities'});
ReservationAmenity.belongsTo(Reservation, {foreignKey: 'reservationId', as: 'reservation'});

AmenityQuota.hasMany(ReservationAmenity, {...restrict, foreignKey: 'quotaId', as: 'reservationAmenities'});
ReservationAmenity.belongsTo(AmenityQuota, {...restrict, foreignKey: 'quotaId', as: 'quota'});

// RESTRICT, no el SET NULL por defecto: un categoryId nulo significa "todas las categorías",
// así que borrar una categoría convertiría sus reglas propias en globales.
const pricingRuleCategory = {...restrict, foreignKey: 'categoryId'};
RoomCategory.hasMany(PricingRule, {...pricingRuleCategory, as: 'pricingRules'});
PricingRule.belongsTo(RoomCategory, {...pricingRuleCategory, as: 'category'});
