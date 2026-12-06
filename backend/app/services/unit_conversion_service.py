"""
Unit Conversion Engine for VSW Inventory 360.
Enforces dimensional integrity (MASS, VOLUME, COUNT).
Prevents invalid conversions across incompatible dimensions.
"""

from typing import Dict, List, Optional, Tuple, Any
from app.core.exceptions import ValidationException

class UnitConversionService:
    """Manages unit catalog and dimensional conversion calculations."""

    def __init__(self):
        # Predefined standard restaurant inventory units
        self._units: Dict[str, Dict[str, Any]] = {
            # MASS
            "kg": {"code": "kg", "name": "Kilogram", "dimension": "MASS", "symbol": "kg", "is_base_unit": True, "to_base_multiplier": 1.0},
            "g": {"code": "g", "name": "Gram", "dimension": "MASS", "symbol": "g", "is_base_unit": False, "to_base_multiplier": 0.001},
            "mg": {"code": "mg", "name": "Milligram", "dimension": "MASS", "symbol": "mg", "is_base_unit": False, "to_base_multiplier": 0.000001},
            # VOLUME
            "ltr": {"code": "ltr", "name": "Litre", "dimension": "VOLUME", "symbol": "L", "is_base_unit": True, "to_base_multiplier": 1.0},
            "ml": {"code": "ml", "name": "Millilitre", "dimension": "VOLUME", "symbol": "ml", "is_base_unit": False, "to_base_multiplier": 0.001},
            # COUNT
            "pcs": {"code": "pcs", "name": "Pieces", "dimension": "COUNT", "symbol": "pcs", "is_base_unit": True, "to_base_multiplier": 1.0},
            "pkt": {"code": "pkt", "name": "Packets", "dimension": "COUNT", "symbol": "pkt", "is_base_unit": False, "to_base_multiplier": 1.0},
            "box": {"code": "box", "name": "Boxes", "dimension": "COUNT", "symbol": "box", "is_base_unit": False, "to_base_multiplier": 10.0},
            "btl": {"code": "btl", "name": "Bottles", "dimension": "COUNT", "symbol": "btl", "is_base_unit": False, "to_base_multiplier": 1.0},
        }

        # Custom pairwise conversion multipliers
        self._custom_conversions: Dict[Tuple[str, str], float] = {
            ("kg", "g"): 1000.0,
            ("g", "kg"): 0.001,
            ("ltr", "ml"): 1000.0,
            ("ml", "ltr"): 0.001,
            ("box", "pcs"): 10.0,
            ("pcs", "box"): 0.1,
        }

    def list_units(self) -> List[Dict[str, Any]]:
        return list(self._units.values())

    def get_unit(self, code: str) -> Optional[Dict[str, Any]]:
        return self._units.get(code.strip().lower())

    def register_unit(self, code: str, name: str, dimension: str, symbol: str, to_base_multiplier: float = 1.0) -> Dict[str, Any]:
        clean_code = code.strip().lower()
        dim = dimension.strip().upper()
        if dim not in ("MASS", "VOLUME", "COUNT"):
            raise ValidationException("Dimension must be 'MASS', 'VOLUME', or 'COUNT'.")

        unit = {
            "code": clean_code,
            "name": name.strip(),
            "dimension": dim,
            "symbol": symbol.strip(),
            "is_base_unit": to_base_multiplier == 1.0,
            "to_base_multiplier": float(to_base_multiplier),
        }
        self._units[clean_code] = unit
        return unit

    def add_conversion(self, from_unit: str, to_unit: str, multiplier: float) -> Dict[str, Any]:
        u_from = self.get_unit(from_unit)
        u_to = self.get_unit(to_unit)
        if not u_from:
            raise ValidationException(f"Source unit '{from_unit}' is not registered.")
        if not u_to:
            raise ValidationException(f"Target unit '{to_unit}' is not registered.")

        if u_from["dimension"] != u_to["dimension"]:
            raise ValidationException(
                f"Cannot define conversion between incompatible dimensions: {u_from['dimension']} ({from_unit}) and {u_to['dimension']} ({to_unit})."
            )

        if multiplier <= 0:
            raise ValidationException("Conversion multiplier must be strictly greater than zero.")

        f_code = u_from["code"]
        t_code = u_to["code"]
        self._custom_conversions[(f_code, t_code)] = float(multiplier)
        self._custom_conversions[(t_code, f_code)] = 1.0 / float(multiplier)

        return {
            "from_unit": f_code,
            "to_unit": t_code,
            "multiplier": float(multiplier),
        }

    def convert_quantity(self, quantity: float, from_unit: str, to_unit: str) -> float:
        """
        Converts quantity from from_unit to to_unit.
        Enforces strict dimensional checking.
        """
        f_clean = from_unit.strip().lower()
        t_clean = to_unit.strip().lower()

        if f_clean == t_clean:
            return round(float(quantity), 4)

        u_from = self.get_unit(f_clean)
        u_to = self.get_unit(t_clean)
        if not u_from:
            raise ValidationException(f"Unrecognized from_unit '{from_unit}'.")
        if not u_to:
            raise ValidationException(f"Unrecognized to_unit '{to_unit}'.")

        # Dimensional validation
        if u_from["dimension"] != u_to["dimension"]:
            raise ValidationException(
                f"Incompatible unit dimensions: cannot convert {u_from['dimension']} ({from_unit}) to {u_to['dimension']} ({to_unit})."
            )

        # Check explicit pairwise map
        if (f_clean, t_clean) in self._custom_conversions:
            return round(quantity * self._custom_conversions[(f_clean, t_clean)], 4)

        # Convert via base multiplier
        base_qty = quantity * u_from.get("to_base_multiplier", 1.0)
        target_qty = base_qty / u_to.get("to_base_multiplier", 1.0)
        return round(target_qty, 4)

unit_conversion_service = UnitConversionService()
