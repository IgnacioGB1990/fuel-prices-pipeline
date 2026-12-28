-- Text helpers reused across models, so names from different sources
-- can be compared and joined (e.g. "Almería" vs "ALMERIA").

-- Uppercase, trimmed, without accents: join key for provinces, municipalities...
{% macro normalize_text(column) -%}
    UPPER(TRIM(TRANSLATE({{ column }}, 'ÁÉÍÓÚÜÑÀÈÌÒÙÇáéíóúüñàèìòùç', 'AEIOUUNAEIOUCaeiouunaeiouc')))
{%- endmacro %}

-- Lowercase snake_case slug: "Gasóleo Premium" -> "gasoleo_premium"
{% macro slugify(column) -%}
    TRIM(
        LOWER(REGEXP_REPLACE(
            TRANSLATE({{ column }}, 'ÁÉÍÓÚÜÑÀÈÌÒÙÇáéíóúüñàèìòùç', 'AEIOUUNAEIOUCaeiouunaeiouc'),
            '[^A-Za-z0-9]+', '_'
        )),
        '_'
    )
{%- endmacro %}