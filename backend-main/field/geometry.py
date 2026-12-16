from decimal import Decimal
from typing import Optional

Polygon = list[tuple[Decimal, Decimal]]


def field_polygon(field) -> Optional[Polygon]:
    """Контур поля [(lat, lon)] в порядке TL, TR, BR, BL; None, если контур не задан (углы по нулям)."""
    corners = [
        (field.pos_top_left_lat, field.pos_top_left_lon),
        (field.pos_top_right_lat, field.pos_top_right_lon),
        (field.pos_bottom_right_lat, field.pos_bottom_right_lon),
        (field.pos_bottom_left_lat, field.pos_bottom_left_lon),
    ]
    if any(lat == 0 and lon == 0 for lat, lon in corners):
        return None
    return corners


def point_in_polygon(lat, lon, polygon: Polygon) -> bool:
    """Чётно-нечётное правило (ray casting); точка на границе считается внутри условно."""
    inside = False
    j = len(polygon) - 1
    for i in range(len(polygon)):
        yi, xi = polygon[i]
        yj, xj = polygon[j]
        if (yi > lat) != (yj > lat) and lon < (xj - xi) * (lat - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside
