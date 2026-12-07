from jatext import best_core, clean_gloss, gloss_options, guess_pos_ja, inflection_of, is_dropped_sense, reference, split_senses


def test_split_senses() -> None:
    assert split_senses("気候 / 風土 /  ") == ["気候", "風土"]


def test_clean_gloss_strips_hints_but_keeps_real_words() -> None:
    assert clean_gloss("〈物〉を壊す") == "壊す"
    assert clean_gloss("(法律で)〈妨害など〉を排除する") == "排除する"
    assert clean_gloss("(…を)はっきりさせる") == "はっきりさせる"
    assert clean_gloss("…にはめこむ") == "はめこむ"  # only one particle is a leftover
    assert clean_gloss("もっと") == "もっと"
    assert clean_gloss("はめこみ") == "はめこみ"
    assert clean_gloss("…を考える") == "考える"


def test_gloss_options_prefers_key_meanings_and_drops_latin() -> None:
    assert gloss_options("『重大な』,決定的な")[0] == "重大な"
    assert gloss_options("《古》汝") == ["汝"]
    assert gloss_options("=analyse") == []


def test_labels_and_references() -> None:
    assert is_dropped_sense("《古》汝")
    assert not is_dropped_sense("〈C〉組織")
    assert reference("=analyse") == "analyse"
    assert inflection_of("analyseの過去・過去分詞") == "analyse"
    assert inflection_of("分析する") is None


def test_best_core_prefers_crisp_and_respects_limit() -> None:
    assert best_core(["非常に長い説明文になっている訳語です", "重要な"]) == "重要な"
    assert best_core(["あいうえおかきくけこさしすせそ"]) is None


def test_guess_pos() -> None:
    assert guess_pos_ja("『重大な』,決定的な") == "adjective"
    assert guess_pos_ja("〈C〉組織,団体") == "noun"
    assert guess_pos_ja("分析する") == "verb"
    assert guess_pos_ja("意味のある") == "adjective"
