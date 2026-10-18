import pytest
import xml.etree.ElementTree as ET
from app.services.connectors.arxiv import ArxivConnector

def test_arxiv_atom_xml_parsing():
    sample_xml = """<?xml version="1.0" encoding="UTF-8"?>
    <feed xmlns="http://www.w3.org/2005/Atom">
      <entry>
        <id>http://arxiv.org/abs/2405.0001v1</id>
        <published>2024-05-01T12:00:00Z</published>
        <title>Advances in Multi-Agent Reasoning</title>
        <summary>This paper investigates collaborative LLM agents solving mathematical problems.</summary>
        <author><name>John Doe</name></author>
      </entry>
    </feed>
    """
    root = ET.fromstring(sample_xml)
    ns = {"atom": "http://www.w3.org/2005/Atom"}
    entry = root.find("atom:entry", ns)
    assert entry is not None

    conn = ArxivConnector()
    title = conn._strip_text(entry.findtext("atom:title", "", ns))
    assert title == "Advances in Multi-Agent Reasoning"
    summary = conn._strip_text(entry.findtext("atom:summary", "", ns))
    assert "collaborative LLM agents" in summary
