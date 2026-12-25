-- Texto para busca: sem acento, minúsculo, espaços simples. Igual a normalizarTexto() de packages/shared. Não depende da extensão unaccent nem do locale.
CREATE FUNCTION sem_acento(t text) RETURNS text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT btrim(regexp_replace(lower(translate(t,
    'ÁÀÂÃÄÅÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑÝáàâãäåéèêëíìîïóòôõöúùûüçñýÿ' || chr(160),
    'aaaaaaeeeeiiiiooooouuuucnyaaaaaaeeeeiiiiooooouuuucnyy ')), '\s+', ' ', 'g'))
$$;
